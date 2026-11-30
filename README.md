# Cortex

Aplicação pessoal de estudo: flashcards com repetição espaçada (SM-2), notas e revisão diária. Monorepo pnpm com API (Fastify + Prisma + SQL Server), web (React + Vite) e um pacote compartilhado (`@cortex/shared`).

## Pré-requisitos

- Docker Desktop (no Windows, com WSL2). O SQL Server exige **pelo menos 2 GB de RAM** disponíveis para o WSL2.
- Opcional, para rodar fora do Docker: Node 24 e pnpm 10 (`corepack enable`).

## Subindo o ambiente de desenvolvimento

```sh
cp .env.example .env   # preencha MSSQL_SA_PASSWORD, SESSION_SECRET, ADMIN_USERNAME e ADMIN_PASSWORD
docker compose up
```

O primeiro boot do SQL Server leva de 30 a 60 s. A API cria o banco, aplica as migrations e roda o seed antes de escutar.

| Serviço | URL |
|---|---|
| Web | http://localhost:5173 |
| API | http://localhost:3000 (`/health`) |
| Swagger | http://localhost:3000/docs (ligado em dev; em prod só com `DOCS_ENABLED=true`) |
| SQL Server | `localhost:1433` (dev apenas) |

Entre com `ADMIN_USERNAME`/`ADMIN_PASSWORD` do `.env`. **O seed só cria o admin se ele não existir; nunca sobrescreve a senha.** Para trocar a senha de um admin existente, altere-a no banco ou apague o volume (`docker compose down -v`, apaga todos os dados).

Hot reload: `apps/api/src`, `apps/api/prisma`, `apps/web/src`, `apps/web/index.html` e `packages/shared/src` são montados no container, com polling ligado (bind mounts do Windows não propagam inotify). O `node_modules` fica na imagem e nunca é montado; ao mudar dependências, rode `docker compose up --build`.

## Comandos úteis

```sh
docker compose logs -f api                      # logs da API
docker compose down                             # para tudo, mantém os dados
docker compose down -v                          # para tudo e apaga o banco

docker compose exec api pnpm test               # testes da API (precisam do banco no ar)
pnpm install && pnpm test                       # testes de todos os pacotes, fora do Docker
pnpm lint && pnpm typecheck

# Nova migration (edite prisma/schema.prisma antes; nunca edite uma migration já aplicada)
docker compose exec api pnpm exec prisma migrate dev --name minha_mudanca
```

### Produção local

```sh
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml down
```

Sobe imagens finais (API como usuário `node`, web em Nginx sem root) e publica só a porta 80 (http://localhost). O banco não expõe porta. O Nginx faz proxy de `/api` para a API.

**Cookie de sessão e HTTPS.** Em produção `COOKIE_SECURE` é `true` por padrão e o navegador só envia cookies `Secure` por HTTPS. `http://localhost` é exceção nos navegadores, mas `http://192.168.x.x` não é: o login "funciona" e a sessão não persiste. Sem HTTPS fora do localhost, defina `COOKIE_SECURE=false` no `.env` (apenas em rede confiável) ou coloque um proxy com TLS na frente.

## Estrutura

```
apps/api         API Fastify, Prisma (prisma/), bootstrap (ensure-db, seed)
apps/web         SPA React + Vite; nginx.conf para prod
packages/shared  Schemas Zod e algoritmo SM-2, usados por api e web
docs/            Especificação e ADRs
```

Decisões de arquitetura: [docs/adr/0001-fundacao.md](docs/adr/0001-fundacao.md). Requisitos: [docs/especificacao.md](docs/especificacao.md).
