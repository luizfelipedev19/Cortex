import { z } from 'zod';
import { checkPassword } from '@cortex/shared';
import { EXAMPLE_ADMIN_PASSWORDS, loadConfig } from '../config.js';
import { createPrisma } from '../plugins/db.js';
import { hashPassword } from '../lib/password.js';

// Conta inicial OPCIONAL: com o cadastro aberto qualquer pessoa cria a própria conta.
// Útil em desenvolvimento ou para ter um primeiro usuário numa instalação privada.
const adminSchema = z.object({
  ADMIN_EMAIL: z.string().trim().toLowerCase().max(254).pipe(z.email()).optional(),
  ADMIN_NAME: z.string().trim().min(1).max(80).optional(),
  ADMIN_PASSWORD: z.string().min(1).max(256).optional(),
});

const config = loadConfig();
const admin = adminSchema.parse(process.env);

if (!admin.ADMIN_EMAIL || !admin.ADMIN_PASSWORD) {
  console.log('Sem ADMIN_EMAIL/ADMIN_PASSWORD: nenhuma conta inicial criada (use a tela de cadastro).');
  process.exit(0);
}

const prisma = createPrisma(config);

try {
  const existing = await prisma.user.findUnique({ where: { email: admin.ADMIN_EMAIL } });
  if (existing) {
    console.log(`conta "${admin.ADMIN_EMAIL}" já existe; nada a fazer`);
  } else {
    // A senha só importa quando a conta é criada; se já existe, o seed não a usa e não deve barrar o boot.
    const problem = checkPassword(admin.ADMIN_PASSWORD, admin.ADMIN_EMAIL);
    if (config.NODE_ENV === 'production') {
      if (EXAMPLE_ADMIN_PASSWORDS.includes(admin.ADMIN_PASSWORD) || admin.ADMIN_PASSWORD.length < 12 || problem) {
        console.error(
          'ADMIN_PASSWORD inválida para produção: use 12+ caracteres, não o valor do .env.example e nada comum.',
        );
        process.exit(1);
      }
    } else if (EXAMPLE_ADMIN_PASSWORDS.includes(admin.ADMIN_PASSWORD)) {
      console.warn('AVISO: ADMIN_PASSWORD usa o valor do .env.example; troque antes de publicar.');
    }
    await prisma.user.create({
      data: {
        email: admin.ADMIN_EMAIL,
        displayName: admin.ADMIN_NAME ?? admin.ADMIN_EMAIL.split('@')[0]!,
        passwordHash: await hashPassword(admin.ADMIN_PASSWORD),
      },
    });
    console.log(`conta "${admin.ADMIN_EMAIL}" criada`);
  }
} finally {
  await prisma.$disconnect();
}
