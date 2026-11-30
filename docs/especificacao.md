# Sistema de Estudos Pessoal — Cortex

> Sistema pessoal para centralizar anotações, flashcards com revisão espaçada, banco de questões e simulados com nota, voltado a certificações (ex.: AWS) e a temas técnicos (Node, PHP, bancos, arquitetura etc.).

## Decisões fechadas

| Ponto | Decisão |
|---|---|
| Nome | **Cortex** (pacotes `@cortex/*`, banco `cortex`) |
| ORM / migrations | **Prisma** (provider `sqlserver`) |
| Autenticação | **Sessão em cookie `httpOnly`** (usuário único) |
| Gerenciador de pacotes | **pnpm** workspaces |
| Validação | **Zod** (compartilhado em `packages/shared`) |

---

## 1. Visão geral

### 1.1 Objetivo
Ter um único lugar para tudo o que for estudado: anotar, transformar anotações em flashcards, revisar com repetição espaçada, praticar com questões, gerar simulados seguindo o padrão de provas reais, e acompanhar o progresso.

### 1.2 Escopo
- **Usuário único** (uso pessoal). Sem multiusuário, sem cadastro público.
- Roda **localmente** via Docker, mas já preparado para ser publicado em servidor no futuro.

### 1.3 Fora do escopo (por enquanto)
- Multiusuário, compartilhamento e colaboração.
- App mobile nativo (a interface será responsiva).
- Geração de questões/cards por IA (fica como evolução futura).

### 1.4 Prova de referência
AWS nível Associate (ex.: Solutions Architect Associate):
- Questões de **escolha única** e **múltipla escolha**.
- **Domínios com pesos percentuais** (ex.: 30 / 26 / 24 / 20).
- **Nota escalada de 100 a 1000**, aprovação em **720**.
- Tudo isso deve ser **configurável**.

---

## 2. Stack

| Camada | Tecnologia |
|---|---|
| Front-end | React + TypeScript (Vite) |
| API | Node.js + **Fastify** + TypeScript |
| Banco | **SQL Server** (imagem Docker oficial, edição Express/Developer) |
| ORM / migrations | Prisma |
| Validação | Zod |
| Infra | Docker + Docker Compose |
| Documentação da API | OpenAPI/Swagger (`@fastify/swagger`) |

Hospedagem futura: `docker compose` completo em EC2/Lightsail; front pode ir para a Vercel apontando para a API. SQL Server Express (10 GB) atende; a imagem pede ao menos 2 GB de RAM.

---

## 3. Requisitos funcionais

### RF-01: Organização do conteúdo
- **RF-01.1** Cadastrar **trilhas/certificações**, cada uma com seus **domínios** e o **peso percentual** de cada domínio.
- **RF-01.2** Cadastrar **temas** hierárquicos (trilha → domínio → tema → subtema).
- **RF-01.3** Marcar **tags** livres em qualquer item (notas, cards, questões).
- **RF-01.4** Busca global por texto em notas, cards e questões, com filtros por trilha, tema e tag.

### RF-02: Anotações
- **RF-02.1** CRUD de notas em **Markdown**, com blocos de código e realce de sintaxe.
- **RF-02.2** Associar nota a um ou mais temas.
- **RF-02.3** Histórico de versões da nota (ao menos as últimas N versões).
- **RF-02.4** Links entre notas (`[[nota]]`) e anexo de imagens.
- **RF-02.5** Criar flashcard ou questão **a partir de um trecho selecionado** da nota.

### RF-03: Flashcards e revisão espaçada
- **RF-03.1** CRUD de flashcards (frente/verso em Markdown). Tipos: básico, cloze (lacuna) e frente-e-verso.
- **RF-03.2** Algoritmo **SM-2** no MVP, guardando intervalo, facilidade, repetições e próxima revisão.
- **RF-03.3** Tela de revisão diária com 4 notas (errei, difícil, bom, fácil) e atalhos de teclado.
- **RF-03.4** Limite diário configurável de cards novos e de revisões.
- **RF-03.5** Suspender, arquivar e redefinir um card.
- **RF-03.6** Histórico completo de revisões (data, nota, tempo de resposta).

### RF-04: Banco de questões
- **RF-04.1** CRUD de questões: escolha única, múltipla escolha (selecionar N), verdadeiro/falso e dissertativa.
- **RF-04.2** Campos: enunciado, alternativas, gabarito, explicação, dificuldade, peso, tema/domínio, fonte e ano.
- **RF-04.3** Referência opcional à nota de origem.
- **RF-04.4** Importação/exportação em JSON e CSV.

### RF-05: Simulados
- **RF-05.1** Gerar simulado escolhendo trilha, quantidade de questões, temas, dificuldade e tempo limite.
- **RF-05.2** Modo "padrão da prova": distribui as questões conforme o peso percentual dos domínios.
- **RF-05.3** Sortear questões priorizando as nunca respondidas ou as com mais erros.
- **RF-05.4** Cronômetro, marcar questão para revisar, navegar, pausar e retomar.
- **RF-05.5** Correção automática. Múltipla escolha: tudo ou nada.
- **RF-05.6** Nota ponderada pelo peso das questões, em escala configurável (padrão 100–1000, aprovação 720).
- **RF-05.7** Resultado com nota, aprovado/reprovado, desempenho por domínio e revisão questão a questão.
- **RF-05.8** Transformar questões erradas em flashcards.

### RF-06: Progresso e estatísticas
- **RF-06.1** Dashboard "hoje": cards pendentes, tempo estudado e streak de dias.
- **RF-06.2** Progresso por trilha, domínio e tema.
- **RF-06.3** Evolução da nota nos simulados.
- **RF-06.4** Pontos fracos (temas com menor taxa de acerto).
- **RF-06.5** Status por tema (não iniciado, estudando, revisando, dominado).
- **RF-06.6** Metas: data da prova, meta de nota, meta diária.
- **RF-06.7** Registro de sessões de estudo.

### RF-07: Administração e dados
- **RF-07.1** Autenticação simples (usuário único com login e senha).
- **RF-07.2** Exportar/importar todos os dados (JSON) e exportar cards para Anki (CSV).
- **RF-07.3** Backup e restore do banco por comando.
- **RF-07.4** Configurações: limites diários, escala de nota, tema claro/escuro, fuso horário.

---

## 4. Requisitos não funcionais

### Arquitetura
- **RNF-01** React + TS no front, Fastify + TS na API, SQL Server.
- **RNF-02** Monorepo com `apps/web`, `apps/api` e `packages/shared` (tipos, schemas).
- **RNF-03** API REST versionada (`/api/v1`), documentada com OpenAPI/Swagger.
- **RNF-04** Validação de entrada e saída com schemas em todos os endpoints.
- **RNF-05** Acesso a dados via ORM com **migrations versionadas**.
- **RNF-06** Camadas separadas (rotas → serviços → repositórios).

### Docker e portabilidade
- **RNF-07** Tudo executa com `docker compose up`: serviços `web`, `api` e `db`.
- **RNF-08** Dockerfiles multi-stage, imagens enxutas, processo sem root.
- **RNF-09** Configuração 100% por variáveis de ambiente (`.env.example` versionado, segredos nunca no repo).
- **RNF-10** Volume persistente para o SQL Server, migrations rodando automaticamente na subida.
- **RNF-11** Healthchecks (`/health`) e `depends_on` com condição de saúde.
- **RNF-12** `docker-compose.yml` (dev, hot reload) e `docker-compose.prod.yml`.

### Segurança
- **RNF-13** Senha com hash forte (argon2 ou bcrypt); sessão com cookie `httpOnly`.
- **RNF-14** `@fastify/helmet`, CORS restrito, rate limit no login.
- **RNF-15** Consultas parametrizadas e sanitização do Markdown renderizado.
- **RNF-16** Em produção, HTTPS e porta do banco nunca exposta.

### Desempenho
- **RNF-17** API < 300 ms nas operações comuns.
- **RNF-18** Índices em `next_review`, `topic_id`, `question_id`; paginação.
- **RNF-19** Fila de revisão do dia < 1 s com dezenas de milhares de cards.

### Confiabilidade e dados
- **RNF-20** FKs e transações nas operações críticas.
- **RNF-21** Backup automatizado e testado com restore.
- **RNF-22** Datas em UTC no banco.
- **RNF-23** Soft delete em notas, cards e questões.

### Qualidade
- **RNF-24** Testes unitários (obrigatórios para SM-2 e cálculo de nota), integração e alguns E2E.
- **RNF-25** ESLint, Prettier, TS estrito e CI (GitHub Actions).
- **RNF-26** Logs estruturados (Pino).

### Usabilidade
- **RNF-27** Responsivo, tema claro e escuro.
- **RNF-28** Atalhos de teclado na revisão e nos simulados.
- **RNF-29** Ações principais em poucos cliques.

---

## 5. Regras de negócio

### 5.1 SM-2
| Botão | q |
|---|---|
| Errei | 1 |
| Difícil | 3 |
| Bom | 4 |
| Fácil | 5 |

- Se `q < 3`: `repetitions = 0` e `interval = 1` dia.
- Se `q >= 3`: incrementa `repetitions`; então
  - `repetitions = 1` → `interval = 1`
  - `repetitions = 2` → `interval = 6`
  - demais → `interval = round(interval * ease)`
- `ease = ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))`, mínimo **1.3**, inicial **2.5**.
- `next_review = hoje + interval` dias.

### 5.2 Nota do simulado
- Cada questão tem um **peso**. Acerto vale o peso; erro vale 0. Múltipla escolha: tudo ou nada.
- `percentual = soma_pesos_acertados / soma_pesos_totais`
- `nota = min + percentual * (max - min)`, padrão `min = 100`, `max = 1000`, aprovação `720`.

### 5.3 Distribuição por domínio
`qtd_domínio = round(N * peso_domínio)`, ajustando o arredondamento para a soma fechar em `N`. Se faltar questão em um domínio, avisa e completa com os demais.

---

## 6. Modelo de dados (rascunho)

Chaves `UNIQUEIDENTIFIER`, datas `DATETIME2` em UTC, texto longo `NVARCHAR(MAX)`, `deleted_at` para soft delete.

| Tabela | Campos principais |
|---|---|
| `tracks` | id, name, description, exam_date, target_score, pass_score, score_min, score_max |
| `domains` | id, track_id, name, weight_percent |
| `topics` | id, track_id, domain_id, parent_id, name, status |
| `notes` | id, title, body_md, created_at, updated_at, deleted_at |
| `note_versions` | id, note_id, body_md, created_at |
| `note_topics` | note_id, topic_id |
| `note_links` | from_note_id, to_note_id |
| `attachments` | id, note_id, file_name, mime_type, path |
| `tags` / `taggings` | tag(id, name); tagging(tag_id, entity_type, entity_id) |
| `cards` | id, topic_id, note_id, type, front_md, back_md, state, ease, interval_days, repetitions, next_review, deleted_at |
| `card_reviews` | id, card_id, rating, response_ms, reviewed_at, interval_before, interval_after |
| `questions` | id, topic_id, domain_id, note_id, type, statement_md, explanation_md, difficulty, weight, source, year, deleted_at |
| `question_options` | id, question_id, text_md, is_correct, position |
| `exams` | id, track_id, config_json, status, started_at, finished_at, time_limit_s, score_raw, score_scaled, passed |
| `exam_questions` | id, exam_id, question_id, position, flagged |
| `exam_answers` | id, exam_question_id, selected_option_ids, text_answer, is_correct, answered_at |
| `study_sessions` | id, topic_id, started_at, ended_at, duration_s |
| `settings` | key, value |
| `users` | id, username, password_hash |

Índices: `cards(next_review, state)`, `cards(topic_id)`, `questions(topic_id)`, `exam_answers(exam_question_id)`, `card_reviews(card_id, reviewed_at)`.

---

## 7. Estrutura do projeto

```
cortex/
├── apps/
│   ├── api/                 # Fastify + TypeScript
│   │   ├── src/
│   │   │   ├── modules/     # notes, cards, questions, exams, stats, auth...
│   │   │   │   └── cards/   # routes.ts, service.ts, repository.ts, schemas.ts
│   │   │   ├── plugins/     # db, auth, swagger, helmet, rate-limit
│   │   │   └── server.ts
│   │   ├── prisma/          # schema.prisma + migrations
│   │   ├── test/
│   │   └── Dockerfile
│   └── web/                 # React + Vite + TypeScript
│       ├── src/
│       └── Dockerfile
├── packages/
│   └── shared/              # tipos e schemas compartilhados
├── scripts/                 # backup.sh, restore.sh
├── docker-compose.yml
├── docker-compose.prod.yml
├── .env.example
└── README.md
```

### 7.1 Serviços Docker
| Serviço | Imagem/Build | Porta | Observações |
|---|---|---|---|
| `db` | `mcr.microsoft.com/mssql/server` | 1433 (só rede interna em prod) | Volume persistente, healthcheck |
| `api` | build `apps/api` | 3000 | Espera `db` saudável, roda migrations |
| `web` | build `apps/web` (Nginx em prod) | 5173 (dev) / 80 (prod) | Proxy para `/api` |

### 7.2 `.env.example`
```
MSSQL_SA_PASSWORD=
DB_HOST=db
DB_PORT=1433
DB_NAME=cortex
DB_USER=sa
DB_PASSWORD=
SESSION_SECRET=
ADMIN_USERNAME=
ADMIN_PASSWORD=
CORS_ORIGIN=http://localhost:5173
LOG_LEVEL=info
TZ=America/Sao_Paulo
```

---

## 8. Roadmap

- **MVP 1 (núcleo):** notas Markdown, temas e tags, flashcards, SM-2, tela de revisão, dashboard "hoje", login, Docker. RF-01, RF-02 (sem versões/links), RF-03, RF-06.1, RF-07.1, RNF-07 a RNF-12.
- **MVP 2 (questões):** RF-04, RF-02.5.
- **MVP 3 (simulados e estatísticas):** RF-05, RF-06.
- **Evolução:** versões e links de notas, backup agendado, exportação Anki, CI, deploy, IA.

## 9. Critérios de aceite do MVP 1
- `docker compose up` sobe web, api e banco do zero, sem passos manuais além do `.env`.
- Criar nota em Markdown, selecionar um trecho e gerar um flashcard.
- Revisar cards do dia com 4 botões e ver `next_review` atualizado conforme o SM-2.
- Reiniciar os containers sem perder dados.
- Testes unitários do SM-2 passando.
- Acesso protegido por login.

## 10. Pontos em aberto
- Prova-alvo exata (guia oficial: domínios, pesos, tempo, nº de questões).
- Origem das questões.
