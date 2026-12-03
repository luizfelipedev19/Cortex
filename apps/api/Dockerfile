# syntax=docker/dockerfile:1
# Build context = raiz do monorepo (ver docker-compose.yml).
FROM node:24-bookworm-slim AS base
# openssl: exigido pelo Prisma no Debian slim.
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/* \
    && corepack enable
WORKDIR /repo

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm fetch
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --offline --frozen-lockfile

FROM deps AS dev
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
WORKDIR /repo/apps/api
EXPOSE 3000
# O generate roda aqui (o bind mount de src esconde o client gerado no build); dev:run não repete.
# Mesmo fluxo do runtime, mas via nodemon (polling por causa do bind mount no Windows).
# O nodemon sai com 143/130 ao receber SIGTERM/SIGINT (fixo no código dele); o trap repassa o sinal,
# espera o shutdown gracioso e sai 0, para `docker compose stop` não parecer falha.
CMD ["sh", "-c", "pnpm prisma:generate && pnpm db:ensure && pnpm db:deploy && pnpm db:seed && { pnpm dev:run & p=$!; trap 'kill -TERM $p; wait $p; exit 0' TERM INT; wait $p; }"]

FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter "@cortex/api..." build \
    && pnpm --filter @cortex/api deploy --prod --legacy /out
# Garante o dist (inclui src/generated compilado em dist/generated) independente do packlist do deploy.
RUN rm -rf /out/dist && cp -r apps/api/dist /out/dist

FROM node:24-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out /app
USER node
EXPOSE 3000
CMD ["sh", "-c", "node dist/bootstrap/ensure-db.js && ./node_modules/.bin/prisma migrate deploy && node dist/bootstrap/seed.js && exec node dist/server.js"]
