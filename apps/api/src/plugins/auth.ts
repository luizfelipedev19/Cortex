import fp from 'fastify-plugin';
import type { FastifyRequest } from 'fastify';
import type { Config } from '../config.js';
import { tenantStorage } from '../lib/tenant.js';
import { createMailer, type Mailer } from '../lib/mailer.js';
import {
  SESSION_COOKIE,
  createAuthService,
  type AuthService,
  type SessionUser,
} from '../modules/auth/service.js';

declare module 'fastify' {
  interface FastifyRequest {
    user: SessionUser | null;
  }
  interface FastifyInstance {
    authService: AuthService;
    getSessionUser(request: FastifyRequest): Promise<SessionUser | null>;
  }
}

const API_PREFIX = '/api/v1';

export const authPlugin = fp<{ config: Config; mailer?: Mailer }>(
  async (app, { config, mailer }) => {
    // Autenticação usa o cliente sem escopo: a tabela de usuários não pertence a nenhum usuário.
    const service = createAuthService(app.prismaRoot, config, mailer ?? createMailer(config, app.log), app.log);
    app.decorate('authService', service);
    app.decorate('getSessionUser', async (request: FastifyRequest) => {
      const raw = request.cookies[SESSION_COOKIE];
      if (!raw) return null;
      const unsigned = request.unsignCookie(raw);
      return unsigned.valid && unsigned.value ? service.resolveSession(unsigned.value) : null;
    });
    app.decorateRequest('user', null);

    // Hook no escopo raiz (plugin fp): vale também para rotas registradas depois do buildApp.
    app.addHook('onRequest', async (request, reply) => {
      // Decide pela rota casada pelo router (não pela URL crua): sem divergência de parsing.
      // Sem rota casada (404), routeOptions.url não é /api/v1*: cai no 404 padrão, igual para anônimos e logados.
      const route = request.routeOptions.url;
      if (route !== API_PREFIX && !route?.startsWith(`${API_PREFIX}/`)) return;
      if (request.routeOptions.config.public === true) return;
      const user = await app.getSessionUser(request);
      if (!user) return reply.code(401).send({ error: 'unauthorized' });
      request.user = user;
    });

    // O contexto do usuário abre no preHandler, DEPOIS de o corpo ser lido: o Fastify lê o corpo por eventos do
    // socket, que rodam fora do contexto aberto no onRequest (o `inject` dos testes não reproduz isso). Em rotas
    // públicas, ou sem usuário, o dono fica nulo e qualquer consulta a dados de usuário falha em vez de vazar.
    app.addHook('preHandler', (request, _reply, done) => {
      tenantStorage.run({ userId: request.user?.id ?? null }, done);
    });
  },
  { name: 'auth', dependencies: ['db', 'security'] },
);
