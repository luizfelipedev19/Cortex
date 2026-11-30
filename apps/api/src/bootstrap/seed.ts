import { z } from 'zod';
import { EXAMPLE_ADMIN_PASSWORDS, loadConfig } from '../config.js';
import { createPrisma } from '../plugins/db.js';
import { hashPassword } from '../lib/password.js';

const adminSchema = z.object({
  ADMIN_USERNAME: z.string().trim().min(1).max(64),
  ADMIN_PASSWORD: z.string().min(8).max(256),
});

const config = loadConfig();
const admin = adminSchema.parse(process.env);

const isExamplePassword = EXAMPLE_ADMIN_PASSWORDS.includes(admin.ADMIN_PASSWORD);

const prisma = createPrisma(config);

try {
  const existing = await prisma.user.findUnique({ where: { username: admin.ADMIN_USERNAME } });
  if (existing) {
    console.log(`admin "${admin.ADMIN_USERNAME}" já existe; nada a fazer`);
  } else {
    // A senha só importa quando o admin é criado; se já existe, o seed não a usa e não deve barrar o boot.
    if (config.NODE_ENV === 'production') {
      if (isExamplePassword || admin.ADMIN_PASSWORD.length < 12) {
        console.error(
          'ADMIN_PASSWORD inválida para produção: use no mínimo 12 caracteres e não o valor do .env.example.',
        );
        process.exit(1);
      }
    } else if (isExamplePassword) {
      console.warn('AVISO: ADMIN_PASSWORD usa o valor do .env.example; troque antes de publicar.');
    }
    await prisma.user.create({
      data: {
        username: admin.ADMIN_USERNAME,
        passwordHash: await hashPassword(admin.ADMIN_PASSWORD),
      },
    });
    console.log(`admin "${admin.ADMIN_USERNAME}" criado`);
  }
} finally {
  await prisma.$disconnect();
}
