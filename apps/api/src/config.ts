import { z } from 'zod';

const boolFlag = z.enum(['true', 'false']).transform((v) => v === 'true');

// Valores do .env.example: servem só para dev; em produção a API e o seed se recusam a usá-los.
// Inclui os valores de exemplo antigos, que ainda podem estar em .env copiados de versões anteriores.
export const EXAMPLE_SESSION_SECRETS: readonly string[] = [
  'troque-este-segredo-antes-de-publicar-0000',
  'troque-por-um-segredo-com-no-minimo-32-caracteres',
];
export const EXAMPLE_ADMIN_PASSWORDS: readonly string[] = [
  'troque-esta-senha-antes-de-publicar',
  'troque-esta-senha',
];

// Nº de saltos de proxy confiáveis (0 = nenhum). 'false' vale 0 por compatibilidade; 'true' é rejeitado
// porque confiar em todos os saltos deixa o cliente forjar o IP via X-Forwarded-For.
const trustProxyHops = z
  .string()
  .regex(/^(false|\d+)$/, 'use o número de proxies confiáveis (inteiro >= 0), ex.: 1')
  .transform((v) => (v === 'false' ? 0 : Number(v)))
  .default(0);

// Lista separada por vírgula (rotação): o primeiro assina, todos verificam.
const sessionSecrets = z
  .string()
  .transform((v) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.string().min(32, 'cada segredo precisa ter no mínimo 32 caracteres')).min(1));

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DB_HOST: z.string().min(1),
    DB_PORT: z.coerce.number().int().min(1).max(65535).default(1433),
    DB_NAME: z.string().min(1).default('cortex'),
    DB_USER: z.string().min(1),
    DB_PASSWORD: z.string().min(1),
    DB_TRUST_SERVER_CERT: boolFlag.default(false),
    SESSION_SECRET: sessionSecrets,
    SESSION_TTL_HOURS: z.coerce.number().int().positive().default(168),
    COOKIE_SECURE: boolFlag.optional(),
    CORS_ORIGIN: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    TRUST_PROXY: trustProxyHops,
    DOCS_ENABLED: boolFlag.optional(),
    // E-mails de confirmação e de redefinição de senha. 'log' só escreve no log da API (dev/testes).
    MAIL_PROVIDER: z.enum(['log', 'resend']).default('log'),
    MAIL_FROM: z.string().default('Cortexo <onboarding@resend.dev>'),
    RESEND_API_KEY: z.string().default(''),
    // Segredo que cifra as chaves de IA guardadas (lista para rotação: o primeiro cifra, todos decifram).
    // Sem ele usa o SESSION_SECRET. Trocar sem manter o antigo na lista faz as chaves salvas pararem de funcionar.
    AI_KEY_SECRET: sessionSecrets.optional(),
    // Endereço público do site: base dos links enviados por e-mail.
    APP_URL: z.url().default('http://localhost:5173'),
  })
  .superRefine((env, ctx) => {
    if (env.MAIL_PROVIDER === 'resend' && !env.RESEND_API_KEY) {
      ctx.addIssue({ code: 'custom', path: ['RESEND_API_KEY'], message: 'obrigatório com MAIL_PROVIDER=resend' });
    }
    if (env.NODE_ENV === 'production' && env.SESSION_SECRET.some((x) => EXAMPLE_SESSION_SECRETS.includes(x))) {
      ctx.addIssue({
        code: 'custom',
        path: ['SESSION_SECRET'],
        message:
          'em produção não use o valor do .env.example; gere um segredo com: openssl rand -hex 32',
      });
    }
  })
  .transform((env) => ({
    ...env,
    COOKIE_SECURE: env.COOKIE_SECURE ?? env.NODE_ENV === 'production',
    DOCS_ENABLED: env.DOCS_ENABLED ?? env.NODE_ENV !== 'production',
  }));

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Configuração inválida:\n${z.prettifyError(result.error)}`);
  }
  if (
    result.data.SESSION_SECRET.some((x) => EXAMPLE_SESSION_SECRETS.includes(x)) &&
    result.data.NODE_ENV !== 'test'
  ) {
    console.warn('AVISO: SESSION_SECRET usa o valor do .env.example; troque antes de publicar.');
  }
  return result.data;
}
