# ADR 0001 — Fundação do Cortex

Status: aceito. Contexto: [especificacao.md](../especificacao.md).

## Decisões

**Abordagem.** Monorepo pnpm com 3 pacotes. `@cortex/shared` é consumido como fonte TS no dev (export condition customizada) e como `dist` compilado em prod. A API roda migrations e seed antes do `listen`. A sessão é um cookie assinado stateless, revogável por `users.session_version`. Trade-off: sem tabela/store de sessões; em troca, o logout invalida todas as sessões, o que está ok para usuário único.

**Versões (majors).** Node 24, pnpm 10 (`packageManager` na raiz, corepack), TS 5.9 strict, Fastify 5, Zod 4, Prisma 7, React 19, Vite 7, Vitest 3+, ESLint 9 (flat config) + typescript-eslint + eslint-config-prettier, Prettier 3.

**Libs da API:** `@fastify/swagger`, `@fastify/swagger-ui`, `fastify-type-provider-zod` (versão compatível com zod 4), `@fastify/helmet`, `@fastify/cors`, `@fastify/rate-limit`, `@fastify/cookie`, `@node-rs/argon2` (prebuild napi, defaults argon2id), `@prisma/client`, `@prisma/adapter-mssql`, `mssql`. O `prisma` vai em **dependencies**, porque o `migrate deploy` roda no container. Dev: `tsx`, `nodemon`.

**Web:** `react-router` 7 e `fetch` simples, sem lib de estado.

### Sessão
- Cookie `cortex_session`, assinado (HMAC) via `@fastify/cookie` com secret = `SESSION_SECRET` (lista separada por vírgula para rotação; cada item ≥ 32 caracteres; o primeiro assina. Em produção, o valor do `.env.example` é recusado).
- Valor: `${userId}.${sessionVersion}.${expEpochSec}`.
- Flags: `httpOnly`, `sameSite=lax`, `path=/`, `secure` vindo de `COOKIE_SECURE` (padrão true em prod), `maxAge` = `SESSION_TTL_HOURS` (padrão 168).
- Hook `onRequest` global no plugin `auth`: faz unsign, confere o `exp`, carrega o usuário pela PK e valida se o `session_version` bate.
- Rotas públicas são marcadas com `config: { public: true }`. Tudo sob `/api/v1` é protegido por padrão; `/health` e `/docs` são públicos.
- Logout: `session_version++` e limpa o cookie.

### Migrations no container
CMD em forma JSON (`sh -c`), sem arquivo `.sh`, para evitar problema de CRLF:
`node dist/bootstrap/ensure-db.js && ./node_modules/.bin/prisma migrate deploy && node dist/bootstrap/seed.js && exec node dist/server.js`

- `ensure-db` conecta no `master` via `mssql` e executa `IF DB_ID(@name) IS NULL CREATE DATABASE` (idempotente).
- O seed cria o admin a partir de `ADMIN_USERNAME`/`ADMIN_PASSWORD` **somente se ele não existir**. Nunca sobrescreve.
- O dev faz o mesmo via `tsx`, mais `prisma generate` antes do nodemon.
- Migration inicial gerada sem banco: `prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script > prisma/migrations/0001_init/migration.sql`, mais `migration_lock.toml` com `provider = "mssql"` (Prisma 7 rejeita "sqlserver").

### Prisma 7
- Generator `prisma-client` com output em `apps/api/src/generated/prisma` (vai no gitignore e no ignore do eslint).
- `prisma.config.ts` monta o `DATABASE_URL` a partir das variáveis `DB_*`.
- Runtime: `new PrismaMssql({ server, port, database, user, password, options: { encrypt: true, trustServerCertificate: true } })`, passando um objeto para evitar escaping da senha.
- URL do CLI: senha entre `{}` — `sqlserver://db:1433;database=cortex;user=sa;password={...};encrypt=true;trustServerCertificate=true`.
- API em ESM: `"type": "module"`, NodeNext.
- **Fallback** se o adapter-mssql do Prisma 7 der problema: Prisma 6.x com `prisma-client-js` e `binaryTargets = ["native","debian-openssl-3.0.x"]`. Decidir isso em U2.

### pnpm workspace no Docker
- Build context na raiz, com `dockerfile: apps/<app>/Dockerfile`. `.dockerignore` na raiz: `**/node_modules`, `**/dist`, `.env`, `.git`.
- Stages:
  1. `base`: `node:24-bookworm-slim` + `corepack enable` + `openssl` via apt.
  2. `deps`: `pnpm fetch` com cache mount, depois `pnpm install --offline --frozen-lockfile`.
  3. `dev`.
  4. `build`: `pnpm --filter @cortex/api... build`, depois `pnpm --filter @cortex/api deploy --prod --legacy /out`.
  5. `runtime`: slim, `USER node`.
- pnpm 10 bloqueia build scripts das dependências: declarar `onlyBuiltDependencies: [prisma, "@prisma/engines", esbuild]` no `pnpm-workspace.yaml`.

### Consumo do shared
- `exports`: `{ ".": { "@cortex/source": "./src/index.ts", "types": "./dist/index.d.ts", "default": "./dist/index.js" } }`.
- No dev: `tsx --conditions=@cortex/source`, `resolve.conditions` no Vite e `customConditions` no `tsconfig.base.json`.
- Mesma versão de zod na API e no shared.

### Hot reload no Windows
Bind mount NTFS não propaga inotify, então tem que usar polling.
- API: `nodemon -L --watch src --watch ../../packages/shared/src -e ts --exec "tsx --conditions=@cortex/source src/server.ts"`.
- Vite: `server.watch.usePolling` controlado por env.
- Montar só `src/`, `prisma/` e `index.html`, **nunca o `node_modules`**.

### Armadilhas de Prisma + SQL Server
- Sem enum: usar `String @db.NVarChar(16)` validado por Zod.
- IDs: `String @id @default(uuid()) @db.UniqueIdentifier`.
- Não dá para indexar `NVarChar(Max)`.
- `ease` é `Float` (não Decimal).
- **Não passar `TZ` ao container do db**, para ele ficar em UTC.
- FKs com múltiplos caminhos de cascade geram erro: usar `NoAction` quando houver ciclo.
- Usar `@map`/`@@map` em snake_case.
- **Nunca editar `0001_init` depois de aplicada**; mudanças futuras entram em migration nova.

### Healthcheck do mssql
- Imagem `mcr.microsoft.com/mssql/server:2022-latest`, `ACCEPT_EULA=Y`, `MSSQL_PID=Express`.
- O sqlcmd fica em `/opt/mssql-tools18/bin/sqlcmd` e exige `-C`. Teste: `["CMD-SHELL", "/opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -P \"$$MSSQL_SA_PASSWORD\" -C -b -Q 'SELECT 1' || exit 1"]`, com interval 10s, retries 10 e start_period 60s.
- Senha do SA: mínimo de 8 caracteres e 3 de 4 classes.
- Volume **nomeado** em `/var/opt/mssql`. Precisa de ≥ 2 GB de RAM no WSL2.

### Config
- `z.coerce.boolean()` converte "false" em true. Usar `z.enum(['true','false']).transform(v => v === 'true')`.
- `TRUST_PROXY` = **número de saltos** confiáveis (0 = ignora XFF). Dev e prod usam 1 (Vite/nginx). O nginx sobrescreve o XFF com `$remote_addr`; o Vite usa `xfwd: true`. Com proxy de borda no deploy, usar `real_ip` no nginx para preservar o IP do cliente.
- A CSP do helmet quebra o swagger-ui: usar `staticCSP: true` e expor `/docs` só se `DOCS_ENABLED` (padrão false em prod).

### Nginx em prod
- `nginxinc/nginx-unprivileged:alpine` na porta 8080.
- `location /api/ { proxy_pass http://api:3000; }` sem barra final, mais os cabeçalhos `X-Forwarded-*`.
- Fallback de SPA: `try_files $uri /index.html`.

## Unidades

Ordem: U1 → (U2 ∥ U4) → U3 → U5.

### U1 — Base do monorepo + shared
**Arquivos da raiz:** `package.json` (com `packageManager`; scripts `lint`, `format`, `typecheck`, `test`, `build` via `pnpm -r`), `pnpm-workspace.yaml` (com `packages` e `onlyBuiltDependencies`), `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`, `customConditions`), `eslint.config.js`, `.prettierrc`, `.prettierignore`, `.editorconfig`, `.gitignore`, `.gitattributes` (`* text=auto eol=lf`).

**Arquivos em `packages/shared/`:** `package.json`, `tsconfig.json`, `tsconfig.build.json`, `src/index.ts`, `src/sm2.ts`, `src/sm2.test.ts`, `src/schemas/auth.ts`, `src/schemas/card.ts`.

```ts
export const RATING = { again: 1, hard: 3, good: 4, easy: 5 } as const;
export type Rating = 1 | 3 | 4 | 5;
export interface Sm2State { ease: number; intervalDays: number; repetitions: number }
export interface Sm2Result extends Sm2State { nextReview: Date }
export const SM2_INITIAL: Readonly<Sm2State>; // { ease: 2.5, intervalDays: 0, repetitions: 0 }
export function sm2(state: Sm2State, q: Rating, now: Date): Sm2Result; // pura; lança se q inválido
export const cardStateSchema; // z.enum(['new','review','suspended','archived'])
export const cardTypeSchema;  // z.enum(['basic','cloze','reversible'])
export const loginBodySchema; // { username: string 1..64 trim, password: string 1..256 }
export const publicUserSchema; // { id: uuid, username: string }
export const authUserResponseSchema; // { user: PublicUser }
export const errorResponseSchema; // { error: string, message?: string }
```

**Regras do SM-2 fixadas:**
- Para `repetitions >= 3`, o intervalo usa o **ease anterior** à atualização.
- O ease é atualizado em **todo** q (inclusive q < 3), arredondado a 2 casas, com piso de 1.3.
- `nextReview = now + intervalDays * 86_400_000` (UTC).

**Testes mínimos:**
- 1ª good: interval 1, reps 1.
- 2ª good: interval 6.
- 3ª good: 15.
- q=1 zera reps, interval 1 e aplica ease −0.54.
- Piso de 1.3.
- easy: ease +0.1.
- hard: ease −0.14.
- `nextReview` correto.
- Imutabilidade do input.

**Aceite:** `pnpm install && pnpm -r typecheck && pnpm lint && pnpm --filter @cortex/shared test && pnpm --filter @cortex/shared build`.

### U2 — Núcleo da API
**Arquivos em `apps/api/`:**
- `package.json`, `tsconfig.json`, `prisma.config.ts`, `prisma/schema.prisma`, `prisma/migrations/0001_init/migration.sql`, `prisma/migrations/migration_lock.toml`.
- Em `src/`: `config.ts`, `app.ts`, `server.ts`, `plugins/db.ts`, `plugins/swagger.ts`, `plugins/security.ts`, `modules/health/routes.ts`, `bootstrap/ensure-db.ts`, `bootstrap/seed.ts`.
- `test/health.test.ts`.

**Schema:**
- `users`: id, username `NVarChar(64)` unique, password_hash `NVarChar(255)`, session_version `Int` default 0, created_at, updated_at.
- `cards`: id, type `NVarChar(16)` default 'basic', front_md/back_md `NVarChar(Max)`, state `NVarChar(16)` default 'new', ease `Float` default 2.5, interval_days `Int` default 0, repetitions `Int` default 0, next_review `DateTime2?`, created_at, updated_at, deleted_at?. Índice `@@index([state, nextReview])`.
- `card_reviews`: id, card_id (FK Cascade), rating `Int`, response_ms `Int?`, reviewed_at default now, interval_before `Int`, interval_after `Int`, `@@index([cardId, reviewedAt])`.

```ts
export const envSchema; export type Config = z.infer<typeof envSchema>;
export function loadConfig(env?: NodeJS.ProcessEnv): Config; // fail-fast
export function buildApp(config: Config, deps?: { prisma?: PrismaClient }): Promise<FastifyInstance>;
```

**Env:** NODE_ENV, HOST, PORT (3000), DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD, SESSION_SECRET (lista, cada ≥ 32), SESSION_TTL_HOURS, COOKIE_SECURE, CORS_ORIGIN (lista separada por vírgula), LOG_LEVEL, TRUST_PROXY (nº de saltos), DB_TRUST_SERVER_CERT, DOCS_ENABLED. Os `ADMIN_*` são validados só no seed.

**Comportamento:**
- `GET /health` → `200 {status:'ok', db:'up'}` ou `503 {status:'error', db:'down'}`, via `$queryRaw\`SELECT 1\``.
- Prefixo `/api/v1`.
- Pino com redact de `req.headers.cookie` e `password`.
- Graceful shutdown em SIGTERM/SIGINT.

**Scripts:** `dev`, `build` (`prisma generate && tsc`), `typecheck`, `test`, `prisma:generate`, `db:deploy`, `db:seed`.

**Aceite:** banco avulso via `docker run`, depois `ensure-db` + `db:deploy` + `test` (health 200) + `build`.

### U3 — Auth
**Arquivos:**
- Em `apps/api/src/`: `plugins/auth.ts`, `modules/auth/{routes,service,repository,schemas}.ts`, `lib/password.ts`.
- `apps/api/test/auth.test.ts`.
- Edição mínima em `app.ts` e `bootstrap/seed.ts`.

**Endpoints:**
- `POST /api/v1/auth/login` (público, body `loginBodySchema`):
  - 200 `{ user }` com Set-Cookie.
  - 401 `{ error: 'invalid_credentials' }`, igual para usuário inexistente, que roda `verify` num hash dummy.
  - 429 por rate limit `{ max: 5, timeWindow: '1 minute' }`.
  - 400 em erro de validação.
- `POST /api/v1/auth/logout` (público, tolerante): `session_version++` se houver sessão válida, limpa o cookie, responde 204.
- `GET /api/v1/auth/me`: 200 `{ user }` ou 401 `{ error: 'unauthorized' }`.

```ts
hashPassword(plain: string): Promise<string>
verifyPassword(hash: string, plain: string): Promise<boolean>
```

**Aceite:**
- Login errado → 401.
- Login certo → 200 com cookie HttpOnly.
- `me` com cookie → 200; sem cookie → 401.
- Logout → 204 e o cookie antigo passa a dar 401.
- 6ª tentativa no mesmo minuto → 429.
- Rota protegida fictícia → 401.

### U4 — Web
**Arquivos em `apps/web/`:** `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, e em `src/`: `main.tsx`, `App.tsx`, `api/client.ts`, `auth/AuthContext.tsx`, `auth/RequireAuth.tsx`, `pages/LoginPage.tsx`, `pages/HomePage.tsx`, `styles/theme.css`, `theme.ts`.

**Comportamento:**
- `apiFetch<T>(path, init?)` usa `credentials: 'same-origin'` e lança `ApiError { status, error }`.
- `/login` envia o form e redireciona para `/`.
- `/` é protegida: chama `/api/v1/auth/me`, mostra o username e tem botão de logout; um 401 leva a `/login`.

**Tema:** variáveis CSS em `:root`, `prefers-color-scheme` como padrão, override por `[data-theme]` no `<html>` (persistido em localStorage).

**Vite:** proxy `/api` → `VITE_API_PROXY_TARGET` (padrão `http://localhost:3000`), `server.host: true`, polling por env, `resolve.conditions` com `@cortex/source`.

**Aceite:** typecheck + build + lint.

### U5 — Docker e README
**Arquivos:** `.dockerignore`, `docker-compose.yml`, `docker-compose.prod.yml`, `.env.example` (seção 7.2 da especificação + SESSION_TTL_HOURS, COOKIE_SECURE, TRUST_PROXY, DOCS_ENABLED, NODE_ENV), `README.md`, `apps/api/Dockerfile`, `apps/web/Dockerfile`, `apps/web/nginx.conf`.

**Dev:**
- `db`: porta 1433, healthcheck, volume `mssql-data`.
- `api`: `target: dev`; monta `src`, `prisma` e `packages/shared/src`; `env_file .env`; `depends_on: db: service_healthy`; healthcheck via `node -e fetch(...)`.
- `web`: `target: dev`, porta 5173, `VITE_API_PROXY_TARGET=http://api:3000`, `depends_on: api: service_healthy`.

**Prod:**
- `db` sem `ports`.
- `api` com `target: runtime`, sem porta publicada, `restart: unless-stopped`.
- `web` com nginx-unprivileged e `80:8080`.

**Aceite:**
- `docker compose up -d --build` deixa tudo healthy.
- `/health` → 200.
- Login via `curl` em `:5173/api/v1/auth/login`, e `me` → 200.
- Login continua funcionando após `down`/`up` (persistência).
- Hot reload funciona.
- Prod: `/api/v1/auth/me` → 401, e `id -u` ≠ 0.

## Riscos
- O Prisma 7 com adapter-mssql é a parte menos madura (há fallback no Prisma 6).
- O primeiro boot do SQL Server leva 30–60 s e exige RAM ≥ 2 GB e senha forte para o SA.
- No Windows: cuidado com CRLF, usar polling e nunca montar o `node_modules`.
- Um cookie roubado vale até expirar ou até o próximo logout.
- Deploy cross-site na Vercel exigirá `SameSite=None`, CORS com credentials e CSRF (fora desta rodada).
- O rate limit em memória depende de `TRUST_PROXY` estar correto.
- Usuário `sa` só para uso local; antes de publicar, criar login dedicado.
