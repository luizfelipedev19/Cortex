# Cortex

Aplicação pessoal de estudo: flashcards com repetição espaçada (SM-2), notas e revisão diária. Monorepo pnpm com API (Fastify + Prisma + SQL Server), web (React + Vite) e um pacote compartilhado (`@cortex/shared`).

## Pré-requisitos

- Docker Desktop (no Windows, com WSL2). O SQL Server exige **pelo menos 2 GB de RAM** disponíveis para o WSL2.
- Opcional, para rodar fora do Docker: Node 24 e pnpm 10 (`corepack enable`).

## Subindo o ambiente de desenvolvimento

```sh
cp .env.example .env   # preencha MSSQL_SA_PASSWORD e SESSION_SECRET (ADMIN_EMAIL/ADMIN_PASSWORD são opcionais)
docker compose up
```

O primeiro boot do SQL Server leva de 30 a 60 s. A API cria o banco, aplica as migrations e roda o seed antes de escutar.

| Serviço | URL |
|---|---|
| Web | http://localhost:5173 |
| API | http://localhost:3000 (`/health`) |
| Swagger | http://localhost:3000/docs (ligado em dev; em prod só com `DOCS_ENABLED=true`) |
| SQL Server | `localhost:1433` (dev apenas) |

No dev as portas são publicadas só em loopback (`127.0.0.1`), então não ficam acessíveis pela rede.

Abra http://localhost:5173 e use **Criar conta**: depois do cadastro você cai na tela de login. Cada conta é isolada: ninguém enxerga os dados de outra. Opcionalmente o seed cria uma conta inicial com `ADMIN_EMAIL`/`ADMIN_PASSWORD` (nunca sobrescreve a senha de uma conta existente).

**Atualizando uma instalação antiga (de um usuário só):** a migração 0010 mantém todos os seus dados e os atribui à conta existente, cujo login passa a ser o e-mail `<usuário antigo>@cortex.local` (espaços viram pontos) com a mesma senha. Troque o e-mail em Configurações → Conta.

Hot reload: `apps/api/src`, `apps/api/prisma`, `apps/web/src`, `apps/web/index.html` e `packages/shared/src` são montados no container, com polling ligado (bind mounts do Windows não propagam inotify). O `node_modules` fica na imagem e nunca é montado; ao mudar dependências, rode `docker compose up --build`.

## Comandos úteis

```sh
docker compose logs -f api                      # logs da API
docker compose down                             # para tudo, mantém os dados
docker compose down -v                          # para tudo e apaga o banco

docker compose exec api pnpm test               # testes da API, dentro do container (precisam do banco; ./apps/api/test é montado)
pnpm install && pnpm --filter @cortex/shared test   # testes do shared, fora do Docker (sem banco)
pnpm lint && pnpm -r typecheck

# Nova migration (edite prisma/schema.prisma antes; nunca edite uma migration já aplicada)
docker compose exec api pnpm exec prisma migrate dev --name minha_mudanca
```

### Produção local

```sh
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml down
```

Sobe imagens finais (API como usuário `node`, web em Nginx sem root) e publica só a porta do web (padrão 80, http://localhost). O banco não expõe porta. O Nginx faz proxy de `/api` para a API. A API recusa subir em produção com o `SESSION_SECRET` do `.env.example` (ou com menos de 32 caracteres), e o seed (quando há conta inicial) recusa senha comum ou com menos de 12 caracteres.

Porta e interface do web: `WEB_PORT` (padrão `80`) e `WEB_BIND` (padrão `0.0.0.0`). Atrás de um proxy de borda no mesmo host, use `WEB_BIND=127.0.0.1`.

**Cookie de sessão e HTTPS.** Em produção `COOKIE_SECURE` é `true` por padrão e o navegador só envia cookies `Secure` por HTTPS. `http://localhost` é exceção nos navegadores, mas `http://192.168.x.x` não é: o login "funciona" e a sessão não persiste. Sem HTTPS, só `localhost` funciona; para outros acessos, coloque um proxy com TLS na frente.

## Antes de publicar

- Troque `SESSION_SECRET` (`openssl rand -hex 32`); a API recusa o valor do exemplo em produção. Se usar conta inicial, `ADMIN_PASSWORD` precisa de 12+ caracteres.
- Use um login SQL dedicado com permissões mínimas no lugar de `sa` (adiado: hoje a API usa `sa`).
- Termine HTTPS na borda (proxy com TLS) e mantenha `COOKIE_SECURE=true`.
- `TRUST_PROXY` = número de proxies confiáveis entre o cliente e a API (os composes usam `1`, o nginx do web). Valor maior que o real deixa o cliente forjar o IP e burlar o rate limit do login.
- Com proxy de borda no mesmo host, `WEB_BIND=127.0.0.1`. Mantenha `TRUST_PROXY=1`: o nginx do web sobrescreve o `X-Forwarded-For` com `$remote_addr`, que seria o IP da borda (todos os clientes cairiam num único balde de rate limit). Para recuperar o IP real, configure no `server` de `apps/web/nginx.conf` (o módulo realip existe na imagem `nginxinc/nginx-unprivileged:alpine`):

  ```nginx
  set_real_ip_from <rede/IP da borda>;
  real_ip_header X-Forwarded-For;
  real_ip_recursive on;
  ```

  A borda deve sobrescrever (não anexar) o `X-Forwarded-For` ou, ao menos, ser a única origem confiável em `set_real_ip_from`. O `nginx.conf` padrão não traz isso (sem borda).
- `SESSION_SECRET` aceita lista separada por vírgula para rotação (o primeiro assina, todos verificam).

## Estrutura

```
apps/api         API Fastify, Prisma (prisma/), bootstrap (ensure-db, seed)
apps/web         SPA React + Vite; nginx.conf para prod
packages/shared  Schemas Zod e algoritmo SM-2, usados por api e web
docs/            Especificação e ADRs
```

Decisões de arquitetura: [docs/adr/0001-fundacao.md](docs/adr/0001-fundacao.md). Requisitos: [docs/especificacao.md](docs/especificacao.md).
