import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';

export interface SearchParams {
  q: string;
  // LIKE já com %...% e curingas escapados.
  pattern: string;
  kinds: { note: boolean; card: boolean };
  topicIdSets: string[][];
  tag?: string;
  skip: number;
  take: number;
}

export interface SearchRow {
  kind: 'note' | 'card';
  id: string;
  title: string;
  snippet: string;
  updated_at: Date;
}

const CI_AI = Prisma.raw('COLLATE Latin1_General_CI_AI');
const SNIPPET_BEFORE = Prisma.raw('40');
const SNIPPET_LEN = Prisma.raw('160');

// Trecho em volta da posição do termo; sem match, o início do texto. Quebras de linha viram espaço.
const snippetOf = (col: Prisma.Sql, pos: Prisma.Sql) => Prisma.sql`
  REPLACE(REPLACE(CASE WHEN ${pos} > 0
    THEN SUBSTRING(${col}, CASE WHEN ${pos} > ${SNIPPET_BEFORE} THEN ${pos} - ${SNIPPET_BEFORE} ELSE 1 END, ${SNIPPET_LEN})
    ELSE LEFT(${col}, ${SNIPPET_LEN}) END, CHAR(13), ' '), CHAR(10), ' ')`;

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
            Prisma.sql`EXISTS (SELECT 1 FROM note_tags x JOIN tags t ON t.id = x.tag_id WHERE x.note_id = n.id AND t.name = ${p.tag})`,
          ]
        : []),
    ];
    return Prisma.sql`
      SELECT 'note' AS kind, n.id AS id, n.title AS title,
        ${snippetOf(Prisma.sql`n.body_md`, Prisma.sql`pb.pos`)} AS snippet,
        n.updated_at AS updated_at
      FROM notes n
      CROSS APPLY (SELECT ${posOf(Prisma.sql`n.body_md`, p)} AS pos) pb
      WHERE n.deleted_at IS NULL
        AND (${like(Prisma.sql`n.title`, p)} OR ${like(Prisma.sql`n.body_md`, p)})
        ${filters.length ? Prisma.sql`AND ${Prisma.join(filters, ' AND ')}` : Prisma.empty}`;
  }

  function cardsQuery(p: SearchParams): Prisma.Sql {
    const filters = [
      ...p.topicIdSets.map((ids) => topicFilter(ids, Prisma.sql`c.topic_id`)),
      ...(p.tag
        ? [
            Prisma.sql`EXISTS (SELECT 1 FROM card_tags x JOIN tags t ON t.id = x.tag_id WHERE x.card_id = c.id AND t.name = ${p.tag})`,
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
      WHERE c.deleted_at IS NULL
        AND (${like(Prisma.sql`c.front_md`, p)} OR ${like(Prisma.sql`c.back_md`, p)})
        ${filters.length ? Prisma.sql`AND ${Prisma.join(filters, ' AND ')}` : Prisma.empty}`;
  }

  return {
    search(p: SearchParams): Promise<SearchRow[]> {
      const parts: Prisma.Sql[] = [];
      if (p.kinds.note) parts.push(notesQuery(p));
      if (p.kinds.card) parts.push(cardsQuery(p));
      return prisma.$queryRaw<SearchRow[]>`
        SELECT kind, id, title, snippet, updated_at
        FROM (${Prisma.join(parts, ' UNION ALL ')}) r
        ORDER BY updated_at DESC, id ASC
        OFFSET ${p.skip} ROWS FETCH NEXT ${p.take} ROWS ONLY`;
    },
  };
}
