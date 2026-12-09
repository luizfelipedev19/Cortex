import fp from 'fastify-plugin';
import type { FastifyRequest } from 'fastify';
import type { Config } from '../config.js';
import { tenantStorage } from '../lib/tenant.js';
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

export const authPlugin = fp<{ config: Config }>(
  async (app, { config }) => {
    // Autenticação usa o cliente sem escopo: a tabela de usuários não pertence a nenhum usuário.
    const service = createAuthService(app.prismaRoot, config);
    app.decorate('authService', service);
    app.decorate('getSessionUser', async (request: FastifyRequest) => {
      const raw = request.cookies[SESSION_COOKIE];
      if (!raw) return null;
      const unsigned = request.unsignCookie(raw);
      return unsigned.valid && unsigned.value ? service.resolveSession(unsigned.value) : null;
    });
    app.decorateRequest('user', null);

    // Primeiro hook: abre o contexto do usuário da requisição. O dono é preenchido após a autenticação;
    // até lá (e em rotas públicas) qualquer consulta a dados de usuário falha em vez de vazar.
    app.addHook('onRequest', (_request, _reply, done) => {
      tenantStorage.run({ userId: null }, done);
    });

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
      const store = tenantStorage.getStore();
      if (!store) throw new Error('Contexto de usuário ausente: o hook de tenant não rodou.');
      store.userId = user.id;
    });
  },
  { name: 'auth', dependencies: ['db', 'security'] },
);
