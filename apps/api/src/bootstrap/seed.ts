import { z } from 'zod';
import { loadConfig } from '../config.js';
import { createPrisma } from '../plugins/db.js';
import { hashPassword } from '../lib/password.js';

const adminSchema = z.object({
  ADMIN_USERNAME: z.string().trim().min(1).max(64),
  ADMIN_PASSWORD: z.string().min(8).max(256),
});

const config = loadConfig();
const admin = adminSchema.parse(process.env);
const prisma = createPrisma(config);

try {
  const existing = await prisma.user.findUnique({ where: { username: admin.ADMIN_USERNAME } });
  if (existing) {
    console.log(`admin "${admin.ADMIN_USERNAME}" já existe; nada a fazer`);
  } else {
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
