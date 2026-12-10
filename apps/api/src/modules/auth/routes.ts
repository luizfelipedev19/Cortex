import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  changePasswordBodySchema,
  deleteAccountBodySchema,
  forgotPasswordBodySchema,
  registerBodySchema,
  resetPasswordBodySchema,
  verifyEmailBodySchema,
  updateProfileBodySchema,
} from '@cortex/shared';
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
  const sessionCookie = (value: string) => ({
    ...cookieOptions,
    signed: true,
    maxAge: config.SESSION_TTL_HOURS * 3600,
    // o valor entra por parâmetro; mantido junto para não esquecer `signed`
    value,
  });
  const err = errorResponseSchema;

  // Cadastro aberto: o limite por IP é mais duro que o do login para dificultar contas em massa.
  app.post(
    '/auth/register',
    {
      config: { public: true, rateLimit: { max: 5, timeWindow: '1 hour' } },
      schema: {
        body: registerBodySchema,
        response: { 201: authUserResponseSchema, 400: err, 409: err, 429: err },
      },
    },
    async (req, reply) => {
      const user = await app.authService.register(req.body);
      // Sem login automático: depois do cadastro a pessoa vai para a tela de login.
      return reply.code(201).send({ user });
    },
  );

  app.post(
    '/auth/login',
    {
      config: { public: true, rateLimit: { max: 5, timeWindow: '1 minute' } },
      schema: {
        body: loginBodySchema,
        response: { 200: authUserResponseSchema, 401: err, 429: err },
      },
    },
    async (req, reply) => {
      const result = await app.authService.login(req.body.email, req.body.password, req.ip);
      if (!result) return reply.code(401).send({ error: 'invalid_credentials' });
      const { value, ...opts } = sessionCookie(result.cookieValue);
      return reply.setCookie(SESSION_COOKIE, value, opts).send({ user: result.user });
    },
  );

  app.post('/auth/logout', { config: { public: true } }, async (req, reply) => {
    const user = await app.getSessionUser(req);
    if (user) await app.authService.logout(user);
    return reply.clearCookie(SESSION_COOKIE, cookieOptions).code(204).send();
  });

  app.get(
    '/auth/me',
    { schema: { response: { 200: authUserResponseSchema, 401: err } } },
    async (req) => ({ user: req.user! }),
  );

  app.patch(
    '/auth/me',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        body: updateProfileBodySchema,
        response: { 200: authUserResponseSchema, 403: err, 409: err },
      },
    },
    async (req, reply) => {
      const { user, cookieValue } = await app.authService.updateProfile(req.user!.id, req.body);
      if (cookieValue) {
        const { value, ...opts } = sessionCookie(cookieValue);
        reply.setCookie(SESSION_COOKIE, value, opts);
      }
      return { user };
    },
  );

  app.post(
    '/auth/password',
    {
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
      schema: { body: changePasswordBodySchema, response: { 204: z.undefined(), 400: err, 403: err } },
    },
    async (req, reply) => {
      const { cookieValue } = await app.authService.changePassword(
        req.user!.id,
        req.body.currentPassword,
        req.body.newPassword,
      );
      const { value, ...opts } = sessionCookie(cookieValue);
      return reply.setCookie(SESSION_COOKIE, value, opts).code(204).send();
    },
  );

  app.post(
    '/auth/accept-terms',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: { response: { 204: z.undefined() } },
    },
    async (req, reply) => {
      await app.authService.acceptTerms(req.user!.id);
      return reply.code(204).send();
    },
  );

  // Os links chegam por e-mail e valem uma vez. Erros iguais para link inválido, usado ou vencido.
  app.post(
    '/auth/verify-email',
    {
      config: { public: true, rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: { body: verifyEmailBodySchema, response: { 204: z.undefined(), 400: err } },
    },
    async (req, reply) => {
      await app.authService.verifyEmail(req.body.token);
      return reply.code(204).send();
    },
  );

  app.post(
    '/auth/resend-verification',
    {
      config: { rateLimit: { max: 3, timeWindow: '1 hour' } },
      schema: { response: { 204: z.undefined() } },
    },
    async (req, reply) => {
      await app.authService.resendVerification(req.user!.id);
      return reply.code(204).send();
    },
  );

  // Resposta idêntica exista ou não a conta: não revela quem tem cadastro.
  app.post(
    '/auth/forgot-password',
    {
      config: { public: true, rateLimit: { max: 5, timeWindow: '1 hour' } },
      schema: { body: forgotPasswordBodySchema, response: { 204: z.undefined(), 429: err } },
    },
    async (req, reply) => {
      await app.authService.forgotPassword(req.body.email);
      return reply.code(204).send();
    },
  );

  app.post(
    '/auth/reset-password',
    {
      config: { public: true, rateLimit: { max: 10, timeWindow: '1 hour' } },
      schema: { body: resetPasswordBodySchema, response: { 204: z.undefined(), 400: err, 429: err } },
    },
    async (req, reply) => {
      await app.authService.resetPassword(req.body.token, req.body.password);
      return reply.code(204).send();
    },
  );

  // POST (e não DELETE com corpo): alguns proxies descartam o corpo de DELETE.
  app.post(
    '/auth/me/delete',
    {
      config: { rateLimit: { max: 3, timeWindow: '1 minute' } },
      schema: { body: deleteAccountBodySchema, response: { 204: z.undefined(), 403: err } },
    },
    async (req, reply) => {
      await app.authService.deleteAccount(req.user!.id, req.body.password);
      return reply.clearCookie(SESSION_COOKIE, cookieOptions).code(204).send();
    },
  );
};
