import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Config } from '../../config.js';
import { SESSION_COOKIE } from './service.js';
import { authUserResponseSchema, errorResponseSchema, loginBodySchema } from './schemas.js';

export const authRoutes: FastifyPluginAsyncZod<{ config: Config }> = async (app, { config }) => {
  const cookieOptions = {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: config.COOKIE_SECURE,
  } as const;

  app.post(
    '/auth/login',
    {
      config: { public: true, rateLimit: { max: 5, timeWindow: '1 minute' } },
      schema: {
        body: loginBodySchema,
        response: { 200: authUserResponseSchema, 401: errorResponseSchema },
      },
    },
    async (req, reply) => {
      const result = await app.authService.login(req.body.username, req.body.password);
      if (!result) return reply.code(401).send({ error: 'invalid_credentials' });
      return reply
        .setCookie(SESSION_COOKIE, result.cookieValue, {
          ...cookieOptions,
          signed: true,
          maxAge: config.SESSION_TTL_HOURS * 3600,
        })
        .send({ user: result.user });
    },
  );

  app.post('/auth/logout', { config: { public: true } }, async (req, reply) => {
    const user = await app.getSessionUser(req);
    if (user) await app.authService.logout(user);
    return reply.clearCookie(SESSION_COOKIE, cookieOptions).code(204).send();
  });

  app.get(
    '/auth/me',
    { schema: { response: { 200: authUserResponseSchema, 401: errorResponseSchema } } },
    async (req) => ({ user: req.user! }),
  );
};
