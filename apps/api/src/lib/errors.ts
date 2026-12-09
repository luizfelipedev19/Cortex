import fp from 'fastify-plugin';

export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    /** Texto curto e seguro para mostrar à pessoa (ex.: o motivo informado pelo provedor de IA). */
    readonly detail?: string,
  ) {
    super(code);
  }
}

export const notFound = () => new AppError(404, 'not_found');

// AppError vira {error}; 5xx (ou sem statusCode) vira 500 genérico, sem vazar message do Prisma/driver.
// Demais 4xx (validação, 404/415/429 do Fastify) seguem para o handler padrão.
export const errorsPlugin = fp(async (app) => {
  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError) return reply.code(err.statusCode).send(err.detail ? { error: err.code, message: err.detail } : { error: err.code });
    const status = (err as { statusCode?: number }).statusCode;
    if (status === undefined || status >= 500) {
      req.log.error({ err }, 'unhandled error');
      return reply.code(500).send({ error: 'internal_error' });
    }
    throw err;
  });
});
