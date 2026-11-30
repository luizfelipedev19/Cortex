import fp from 'fastify-plugin';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';
import type { Config } from '../config.js';

export const swaggerPlugin = fp<{ config: Config }>(
  async (app, { config }) => {
    if (!config.DOCS_ENABLED) return;
    await app.register(swagger, {
      openapi: { info: { title: 'Cortex API', version: '0.0.0' } },
      transform: jsonSchemaTransform,
    });
    // staticCSP: a CSP padrão do helmet bloqueia os assets inline do swagger-ui.
    await app.register(swaggerUi, { routePrefix: '/docs', staticCSP: true });
  },
  { name: 'swagger' },
);
