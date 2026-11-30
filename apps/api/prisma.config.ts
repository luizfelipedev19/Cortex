import { defineConfig } from 'prisma/config';

const { DB_HOST = 'localhost', DB_PORT = '1433', DB_NAME = 'cortex', DB_USER = 'sa' } = process.env;
const password = process.env.DB_PASSWORD ?? '';

// Senha entre {} para não precisar escapar caracteres especiais.
const url = `sqlserver://${DB_HOST}:${DB_PORT};database=${DB_NAME};user=${DB_USER};password={${password}};encrypt=true;trustServerCertificate=true`;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url },
});
