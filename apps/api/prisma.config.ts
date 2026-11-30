import { defineConfig } from 'prisma/config';

const REQUIRED = ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME'] as const;

function buildUrl(): string {
  const missing = REQUIRED.filter((k) => !process.env[k]);
  if (missing.length > 0) {
    throw new Error(`Variáveis de ambiente ausentes para o banco: ${missing.join(', ')}`);
  }
  const { DB_HOST, DB_NAME, DB_USER, DB_PASSWORD, DB_PORT = '1433' } = process.env;
  const trustCert = process.env.DB_TRUST_SERVER_CERT === 'true';
  // Senha entre {} para não precisar escapar caracteres especiais.
  return `sqlserver://${DB_HOST}:${DB_PORT};database=${DB_NAME};user=${DB_USER};password={${DB_PASSWORD}};encrypt=true;trustServerCertificate=${trustCert}`;
}

// `prisma generate` roda no build sem env nem banco: a URL só é montada (e validada) quando lida.
const datasource = {
  get url(): string {
    return buildUrl();
  },
};

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource,
});
