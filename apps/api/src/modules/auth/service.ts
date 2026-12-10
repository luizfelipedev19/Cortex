import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { CURRENT_TERMS_VERSION, checkPassword } from '@cortex/shared';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import type { Config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import type { Mailer } from '../../lib/mailer.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { createAuthRepository } from './repository.js';

export const SESSION_COOKIE = 'cortex_session';

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  headline: string | null;
  avatarVersion: number;
  bannerVersion: number;
  emailVerified: boolean;
  termsAccepted: boolean;
}

const uuid = z.uuid();

function parseSession(value: string): { userId: string; version: number; exp: number } | null {
  const parts = value.split('.');
  if (parts.length !== 3) return null;
  const [userId, v, e] = parts as [string, string, string];
  const version = Number(v);
  const exp = Number(e);
  if (!uuid.safeParse(userId).success || !Number.isInteger(version) || !Number.isInteger(exp)) {
    return null;
  }
  return { userId, version, exp };
}

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/**
 * Limite de tentativas de login em memória (basta enquanto houver uma única instância da API).
 * Duas chaves: (e-mail + IP), baixa, trava quem está errando sem deixar um atacante trancar o dono da
 * conta, que entra de outro IP; e só o e-mail, bem mais alta, que barra ataques distribuídos.
 */
export class LoginThrottle {
  private readonly fails = new Map<string, { count: number; first: number }>();

  constructor(
    private readonly max = 10,
    private readonly windowMs = 15 * 60_000,
  ) {}

  blocked(key: string, now = Date.now()): boolean {
    const f = this.fails.get(key);
    if (!f) return false;
    if (now - f.first > this.windowMs) {
      this.fails.delete(key);
      return false;
    }
    return f.count >= this.max;
  }

  fail(key: string, now = Date.now()): void {
    const f = this.fails.get(key);
    if (!f || now - f.first > this.windowMs) this.fails.set(key, { count: 1, first: now });
    else f.count += 1;
    // Evita crescer sem limite sob ataque com muitos e-mails diferentes.
    if (this.fails.size > 10_000) {
      for (const [k, v] of this.fails) if (now - v.first > this.windowMs) this.fails.delete(k);
    }
  }

  reset(key: string): void {
    this.fails.delete(key);
  }
}

/** `prisma` aqui é o cliente SEM escopo de usuário (ver createAuthRepository). */
const VERIFY_TTL_MS = 48 * 3600_000;
const RESET_TTL_MS = 60 * 60_000;
/** Pedidos de redefinição para a mesma conta: no máximo um por minuto (evita usar o site para encher a caixa de alguém). */
const RESET_COOLDOWN_MS = 60_000;

const hashToken = (raw: string) => createHash('sha256').update(raw).digest('hex');

export function createAuthService(
  prisma: PrismaClient,
  config: Config,
  mailer: Mailer = { send: async () => {} },
  log: { warn: (o: object, m: string) => void } = { warn: () => {} },
) {
  const repo = createAuthRepository(prisma);
  const originThrottle = new LoginThrottle(10, 15 * 60_000);
  const accountThrottle = new LoginThrottle(100, 15 * 60_000);
  // Hash pré-computado: usuário inexistente paga o mesmo custo de verify que senha errada.
  const dummyHash = hashPassword('cortex-dummy-password');

  const cookieFor = (u: { id: string; sessionVersion: number }) => {
    const exp = Math.floor(Date.now() / 1000) + config.SESSION_TTL_HOURS * 3600;
    return `${u.id}.${u.sessionVersion}.${exp}`;
  };
  const toUser = (u: Omit<SessionUser, 'emailVerified' | 'termsAccepted'> & { emailVerifiedAt: Date | null; termsVersion: string | null }): SessionUser => ({
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    headline: u.headline,
    avatarVersion: u.avatarVersion,
    bannerVersion: u.bannerVersion,
    emailVerified: u.emailVerifiedAt !== null,
    termsAccepted: u.termsVersion === CURRENT_TERMS_VERSION,
  });

  /** Gera um link de uso único; só o hash vai para o banco. */
  async function issueToken(user: { id: string; email: string }, kind: 'verify' | 'reset', ttlMs: number): Promise<string> {
    const raw = randomBytes(32).toString('base64url');
    await repo.replaceToken({ userId: user.id, kind, email: user.email, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + ttlMs) });
    return raw;
  }

  /** Envio em segundo plano: a resposta da API não pode depender (nem revelar pelo tempo) do que aconteceu com o e-mail. */
  function sendInBackground(job: () => Promise<void>): void {
    void job().catch((e: unknown) => log.warn({ err: e instanceof Error ? e.message : String(e) }, 'falha ao enviar e-mail'));
  }

  // Saudação fixa: o nome vem de quem cadastrou e o e-mail pode ir a um endereço que não é dele (texto de phishing).
  async function sendVerification(user: { id: string; email: string }): Promise<void> {
    const token = await issueToken(user, 'verify', VERIFY_TTL_MS);
    await mailer.send({
      to: user.email,
      subject: 'Confirme seu e-mail no Cortexo',
      text: `Olá!\n\nConfirme seu e-mail para proteger sua conta:\n${config.APP_URL}/verify-email?token=${token}\n\nO link vale por 48 horas. Se você não criou uma conta no Cortex, ignore esta mensagem.`,
    });
  }

  async function confirmPassword(userId: string, password: string): Promise<void> {
    const user = await repo.findById(userId);
    if (!user || !(await verifyPassword(user.passwordHash, password))) {
      throw new AppError(403, 'invalid_password');
    }
  }

  return {
    async register(input: { email: string; displayName: string; password: string; acceptTerms: true }): Promise<SessionUser> {
      if (await repo.findByEmail(input.email)) throw new AppError(409, 'email_taken');
      const passwordHash = await hashPassword(input.password);
      try {
        const created = await repo.create({
          email: input.email,
          displayName: input.displayName,
          passwordHash,
          termsAcceptedAt: new Date(),
          termsVersion: CURRENT_TERMS_VERSION,
        });
        sendInBackground(() => sendVerification(created));
        return toUser(created);
      } catch (e) {
        // Dois cadastros simultâneos com o mesmo e-mail: o índice único decide.
        if (isUniqueViolation(e)) throw new AppError(409, 'email_taken');
        throw e;
      }
    },

    /** `null` = credenciais inválidas; lança 429 quando essa origem (ou a conta, em ataque distribuído) está bloqueada. */
    async login(
      email: string,
      password: string,
      ip: string,
    ): Promise<{ user: SessionUser; cookieValue: string } | null> {
      const perOrigin = `${email}|${ip}`;
      if (originThrottle.blocked(perOrigin) || accountThrottle.blocked(email)) {
        throw new AppError(429, 'too_many_attempts');
      }
      const user = await repo.findByEmail(email);
      const ok = await verifyPassword(user?.passwordHash ?? (await dummyHash), password);
      if (!user || !ok) {
        originThrottle.fail(perOrigin);
        accountThrottle.fail(email);
        return null;
      }
      originThrottle.reset(perOrigin);
      return { user: toUser(user), cookieValue: cookieFor(user) };
    },

    async resolveSession(value: string): Promise<SessionUser | null> {
      const s = parseSession(value);
      if (!s || s.exp <= Math.floor(Date.now() / 1000)) return null;
      const user = await repo.findSessionById(s.userId);
      if (!user || user.sessionVersion !== s.version) return null;
      return toUser(user);
    },

    async logout(user: SessionUser): Promise<void> {
      await repo.bumpSessionVersion(user.id);
    },

    /** Troca a senha, encerra as demais sessões e devolve um cookie novo para a sessão atual. */
    async changePassword(
      userId: string,
      currentPassword: string,
      newPassword: string,
    ): Promise<{ cookieValue: string }> {
      await confirmPassword(userId, currentPassword);
      await repo.setPassword(userId, await hashPassword(newPassword));
      const fresh = await repo.findSessionById(userId);
      if (!fresh) throw new AppError(401, 'unauthorized');
      return { cookieValue: cookieFor(fresh) };
    },

    async updateProfile(
      userId: string,
      patch: { displayName?: string; headline?: string | null; email?: string; currentPassword?: string },
    ): Promise<{ user: SessionUser; cookieValue: string | null }> {
      const current = await repo.findById(userId);
      if (!current) throw new AppError(401, 'unauthorized');
      const emailChanged = patch.email !== undefined && patch.email !== current.email;
      if (emailChanged) {
        if (!patch.currentPassword) throw new AppError(403, 'invalid_password');
        await confirmPassword(userId, patch.currentPassword);
        if (await repo.findByEmail(patch.email!)) throw new AppError(409, 'email_taken');
      }
      try {
        const updated = await repo.update(userId, {
          displayName: patch.displayName,
          // Texto vazio apaga a frase.
          headline: patch.headline === undefined ? undefined : patch.headline?.trim() || null,
          email: emailChanged ? patch.email : undefined,
          // Endereço novo: volta a ser não confirmado até a pessoa abrir o link enviado a ele.
          emailVerifiedAt: emailChanged ? null : undefined,
        });
        if (!emailChanged) return { user: toUser(updated), cookieValue: null };
        // Trocar o e-mail encerra as demais sessões (como a troca de senha): quem retomou a conta é barrado.
        await repo.bumpSessionVersion(userId);
        const fresh = await repo.findSessionById(userId);
        if (!fresh) throw new AppError(401, 'unauthorized');
        sendInBackground(() => sendVerification(updated));
        return { user: toUser(fresh), cookieValue: cookieFor(fresh) };
      } catch (e) {
        if (isUniqueViolation(e)) throw new AppError(409, 'email_taken');
        throw e;
      }
    },

    /** Registra o aceite da versão vigente dos Termos e da Política (quem já tinha conta aceita ao entrar). */
    async acceptTerms(userId: string): Promise<void> {
      await repo.acceptTerms(userId, CURRENT_TERMS_VERSION);
    },

    /** Reenvia o link de confirmação da conta logada (o limite de uso fica na rota). */
    async resendVerification(userId: string): Promise<void> {
      const user = await repo.findById(userId);
      if (!user || user.emailVerifiedAt) return;
      sendInBackground(() => sendVerification(user));
    },

    /** Confirma o e-mail. Link inválido, usado, vencido ou de um endereço antigo dá o mesmo erro. */
    async verifyEmail(token: string): Promise<void> {
      const row = await repo.findToken(hashToken(token), 'verify');
      const user = row ? await repo.findById(row.userId) : null;
      if (!row || !user || user.email !== row.email || !(await repo.consumeToken(row.id))) {
        throw new AppError(400, 'invalid_token');
      }
      await repo.markVerified(user.id);
    },

    /** Sempre responde igual, exista ou não a conta (não revela quem tem cadastro). */
    async forgotPassword(email: string): Promise<void> {
      const user = await repo.findByEmail(email);
      if (!user) return;
      const last = await repo.latestTokenAt(user.id, 'reset');
      if (last && Date.now() - last.getTime() < RESET_COOLDOWN_MS) return;
      sendInBackground(async () => {
        const token = await issueToken(user, 'reset', RESET_TTL_MS);
        await mailer.send({
          to: user.email,
          subject: 'Redefinir sua senha do Cortexo',
          text: `Olá!\n\nPara escolher uma nova senha, abra:\n${config.APP_URL}/reset-password?token=${token}\n\nO link vale por 1 hora e só funciona uma vez. Se não foi você, ignore esta mensagem: sua senha continua a mesma.`,
        });
      });
    },

    /** Define a nova senha, encerra todas as sessões abertas e consome o link. */
    async resetPassword(token: string, newPassword: string): Promise<void> {
      const row = await repo.findToken(hashToken(token), 'reset');
      const user = row ? await repo.findById(row.userId) : null;
      if (!row || !user || user.email !== row.email) throw new AppError(400, 'invalid_token');
      if (checkPassword(newPassword, user.email)) throw new AppError(400, 'weak_password');
      if (!(await repo.consumeToken(row.id))) throw new AppError(400, 'invalid_token');
      await repo.setPassword(user.id, await hashPassword(newPassword));
      // Abriu o link na própria caixa de entrada: isso também prova que o e-mail é dela.
      if (!user.emailVerifiedAt) await repo.markVerified(user.id);
    },

    async deleteAccount(userId: string, password: string): Promise<void> {
      await confirmPassword(userId, password);
      await repo.deleteAccount(userId);
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
