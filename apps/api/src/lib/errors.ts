import fp from 'fastify-plugin';

export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export const notFound = () => new AppError(404, 'not_found');

// Converte AppError no formato {error}; demais erros seguem para o handler padrão do Fastify.
export const errorsPlugin = fp(async (app) => {
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof AppError) return reply.code(err.statusCode).send({ error: err.code });
    throw err;
  });
});
