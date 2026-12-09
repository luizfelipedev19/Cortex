import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { currentUserId } from '../../lib/tenant.js';

export interface SearchParams {
  q: string;
  // LIKE já com %...% e curingas escapados.
  pattern: string;
  // Padrão LIKE de questões: normalizeSearch(q) já com %...% e curingas escapados (search_text é normalizado).
  questionPattern: string;
  kinds: { note: boolean; card: boolean; question: boolean };
  topicIdSets: string[][];
  tag?: string;
  skip: number;
  take: number;
}

export interface SearchRow {
  kind: 'note' | 'card' | 'question';
  id: string;
  title: string;
  snippet: string;
  updated_at: Date;
}

const CI_AI = Prisma.raw('COLLATE Latin1_General_CI_AI');
const SNIPPET_BEFORE = Prisma.raw('40');
const SNIPPET_LEN = Prisma.raw('160');

// Trecho em volta da posição do termo; sem match, o início do texto. Quebras de linha viram espaço.
// O CAST tira o tipo LOB (NVARCHAR(MAX)) do snippet: sem ele o Sort do ORDER BY do UNION carrega LOB
// por linha casada e despeja em worktable (dezenas de milhares de lob reads com 5k+ questões).
const snippetOf = (col: Prisma.Sql, pos: Prisma.Sql) => Prisma.sql`
  CAST(REPLACE(REPLACE(CASE WHEN ${pos} > 0
    THEN SUBSTRING(${col}, CASE WHEN ${pos} > ${SNIPPET_BEFORE} THEN ${pos} - ${SNIPPET_BEFORE} ELSE 1 END, ${SNIPPET_LEN})
    ELSE LEFT(${col}, ${SNIPPET_LEN}) END, CHAR(13), ' '), CHAR(10), ' ') AS NVARCHAR(200))`;

const topicFilter = (ids: string[], column: Prisma.Sql) =>
  ids.length ? Prisma.sql`${column} IN (${Prisma.join(ids)})` : Prisma.sql`1 = 0`;

export function createSearchRepository(prisma: PrismaClient) {
  const like = (col: Prisma.Sql, p: SearchParams) =>
    Prisma.sql`${col} ${CI_AI} LIKE ${p.pattern} ESCAPE '\\'`;
  const posOf = (col: Prisma.Sql, p: SearchParams) =>
    Prisma.sql`CHARINDEX(${p.q} ${CI_AI}, ${col} ${CI_AI})`;

  function notesQuery(p: SearchParams): Prisma.Sql {
    const filters = [
      ...p.topicIdSets.map(
        (ids) =>
          Prisma.sql`EXISTS (SELECT 1 FROM note_topics x WHERE x.note_id = n.id AND ${topicFilter(ids, Prisma.sql`x.topic_id`)})`,
      ),
      ...(p.tag
        ? [
            Prisma.sql`EXISTS (SELECT 1 FROM note_tags x JOIN tags t ON t.id = x.tag_id WHERE x.note_id = n.id AND t.name = ${p.tag} AND t.user_id = ${currentUserId()})`,
          ]
        : []),
    ];
    return Prisma.sql`
      SELECT 'note' AS kind, n.id AS id, n.title AS title,
        ${snippetOf(Prisma.sql`n.body_md`, Prisma.sql`pb.pos`)} AS snippet,
        n.updated_at AS updated_at
      FROM notes n
      CROSS APPLY (SELECT ${posOf(Prisma.sql`n.body_md`, p)} AS pos) pb
      WHERE n.user_id = ${currentUserId()} AND n.deleted_at IS NULL
        AND (${like(Prisma.sql`n.title`, p)} OR ${like(Prisma.sql`n.body_md`, p)})
        ${filters.length ? Prisma.sql`AND ${Prisma.join(filters, ' AND ')}` : Prisma.empty}`;
  }

  function cardsQuery(p: SearchParams): Prisma.Sql {
    const filters = [
      ...p.topicIdSets.map((ids) => topicFilter(ids, Prisma.sql`c.topic_id`)),
      ...(p.tag
        ? [
            Prisma.sql`EXISTS (SELECT 1 FROM card_tags x JOIN tags t ON t.id = x.tag_id WHERE x.card_id = c.id AND t.name = ${p.tag} AND t.user_id = ${currentUserId()})`,
          ]
        : []),
    ];
    return Prisma.sql`
      SELECT 'card' AS kind, c.id AS id, c.preview AS title,
        CASE WHEN pf.pos > 0
          THEN ${snippetOf(Prisma.sql`c.front_md`, Prisma.sql`pf.pos`)}
          ELSE ${snippetOf(Prisma.sql`c.back_md`, Prisma.sql`pk.pos`)} END AS snippet,
        c.updated_at AS updated_at
      FROM cards c
      CROSS APPLY (SELECT ${posOf(Prisma.sql`c.front_md`, p)} AS pos) pf
      CROSS APPLY (SELECT ${posOf(Prisma.sql`c.back_md`, p)} AS pos) pk
      WHERE c.user_id = ${currentUserId()} AND c.deleted_at IS NULL
        AND (${like(Prisma.sql`c.front_md`, p)} OR ${like(Prisma.sql`c.back_md`, p)})
        ${filters.length ? Prisma.sql`AND ${Prisma.join(filters, ' AND ')}` : Prisma.empty}`;
  }

  function questionsQuery(p: SearchParams): Prisma.Sql {
    const filters = [
      ...p.topicIdSets.map((ids) => topicFilter(ids, Prisma.sql`q.topic_id`)),
      ...(p.tag
        ? [
            Prisma.sql`EXISTS (SELECT 1 FROM question_tags x JOIN tags t ON t.id = x.tag_id WHERE x.question_id = q.id AND t.name = ${p.tag} AND t.user_id = ${currentUserId()})`,
          ]
        : []),
    ];
    // Sem match no enunciado (termo só em alternativa/explicação), pos = 0 e o snippet é o início do enunciado.
    return Prisma.sql`
      SELECT 'question' AS kind, q.id AS id, q.preview AS title,
        ${snippetOf(Prisma.sql`q.statement_md`, Prisma.sql`ps.pos`)} AS snippet,
        q.updated_at AS updated_at
      FROM questions q
      CROSS APPLY (SELECT ${posOf(Prisma.sql`q.statement_md`, p)} AS pos) ps
      WHERE q.user_id = ${currentUserId()} AND q.deleted_at IS NULL
        AND q.search_text COLLATE Latin1_General_BIN2 LIKE ${p.questionPattern} ESCAPE '\\'
        ${filters.length ? Prisma.sql`AND ${Prisma.join(filters, ' AND ')}` : Prisma.empty}`;
  }

  return {
    search(p: SearchParams): Promise<SearchRow[]> {
      const parts: Prisma.Sql[] = [];
      if (p.kinds.note) parts.push(notesQuery(p));
      if (p.kinds.card) parts.push(cardsQuery(p));
      if (p.kinds.question) parts.push(questionsQuery(p));
      if (parts.length === 0) return Promise.resolve([]);
      return prisma.$queryRaw<SearchRow[]>`
        SELECT kind, id, title, snippet, updated_at
        FROM (${Prisma.join(parts, ' UNION ALL ')}) r
        ORDER BY updated_at DESC, id ASC
        OFFSET ${p.skip} ROWS FETCH NEXT ${p.take} ROWS ONLY`;
    },
  };
}
