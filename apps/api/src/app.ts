import Fastify, { type FastifyInstance } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { PrismaClient } from './generated/prisma/client.js';
import type { Config } from './config.js';
import { dbPlugin } from './plugins/db.js';
import { securityPlugin } from './plugins/security.js';
import { swaggerPlugin } from './plugins/swagger.js';
import type { Mailer } from './lib/mailer.js';
import { authPlugin } from './plugins/auth.js';
import { authRoutes } from './modules/auth/routes.js';
import { healthRoutes } from './modules/health/routes.js';
import { tracksRoutes } from './modules/tracks/routes.js';
import { topicsRoutes } from './modules/topics/routes.js';
import { tagsRoutes } from './modules/tags/routes.js';
import { engagementRoutes } from './modules/engagement/routes.js';
import { rewardsRoutes } from './modules/rewards/routes.js';
import { diagnosisRoutes } from './modules/diagnosis/routes.js';
import { foldersRoutes } from './modules/folders/routes.js';
import { planRoutes } from './modules/plan/routes.js';
import { accountExportRoutes } from './modules/account-export/routes.js';
import { aiRoutes } from './modules/ai/routes.js';
import { questionCollectionsRoutes } from './modules/question-collections/routes.js';
import { friendsRoutes } from './modules/friends/routes.js';
import { noteImagesRoutes } from './modules/note-images/routes.js';
import { profileRoutes } from './modules/profile/routes.js';
import { notesRoutes } from './modules/notes/routes.js';
import { settingsRoutes } from './modules/settings/routes.js';
import { cardsRoutes } from './modules/cards/routes.js';
import { reviewRoutes } from './modules/review/routes.js';
import { dashboardRoutes } from './modules/dashboard/routes.js';
import { questionsRoutes } from './modules/questions/routes.js';
import { examsRoutes } from './modules/exams/routes.js';
import { statsRoutes } from './modules/stats/routes.js';
import { studySessionsRoutes } from './modules/study-sessions/routes.js';
import { questionsTransferRoutes } from './modules/questions/transfer.routes.js';
import { searchRoutes } from './modules/search/routes.js';
import { errorsPlugin } from './lib/errors.js';

declare module 'fastify' {
  interface FastifyContextConfig {
    public?: boolean;
  }
}

export async function buildApp(
  config: Config,
  deps: { prisma?: PrismaClient; mailer?: Mailer } = {},
): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      redact: ['req.headers.cookie', 'req.body.password', 'password'],
    },
    // Confia nos n saltos mais próximos (0 = nenhum; ignora X-Forwarded-For). Equivale a `trustProxy: n`,
    // que o Fastify aceita em runtime mas os tipos não declaram.
    trustProxy:
      config.TRUST_PROXY > 0 ? (_addr: string, hop: number) => hop < config.TRUST_PROXY : false,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // swagger precisa ser registrado antes das rotas para capturá-las.
  await app.register(swaggerPlugin, { config });
  await app.register(securityPlugin, { config });
  await app.register(dbPlugin, { config, prisma: deps.prisma });

  await app.register(errorsPlugin);
  await app.register(authPlugin, { config, mailer: deps.mailer });

  await app.register(healthRoutes);
  await app.register(authRoutes, { prefix: '/api/v1', config });
  await app.register(
    async (api) => {
      await api.register(tracksRoutes);
      await api.register(topicsRoutes);
      await api.register(tagsRoutes);
      await api.register(foldersRoutes);
      await api.register(planRoutes);
      await api.register(engagementRoutes);
      await api.register(rewardsRoutes);
      await api.register(diagnosisRoutes);
      await api.register(profileRoutes);
      await api.register(noteImagesRoutes);
      await api.register(accountExportRoutes);
      await api.register(friendsRoutes);
      await api.register(questionCollectionsRoutes);
      await api.register(aiRoutes, { config });
      await api.register(notesRoutes);
      await api.register(settingsRoutes);
      await api.register(cardsRoutes);
      await api.register(reviewRoutes);
      await api.register(dashboardRoutes);
      await api.register(questionsRoutes);
      await api.register(examsRoutes);
      await api.register(statsRoutes);
      await api.register(studySessionsRoutes);
      await api.register(questionsTransferRoutes);
      await api.register(searchRoutes);
    },
    { prefix: '/api/v1' },
  );

  return app;
}
