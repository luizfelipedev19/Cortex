import type { Topic } from '@cortex/shared';

export interface TopicRow {
  topic: Topic;
  depth: number;
}

/** Ordena a lista plana em pré-ordem (pais antes dos filhos), com a profundidade de cada nó. */
export function flattenTopics(topics: Topic[]): TopicRow[] {
  const ids = new Set(topics.map((t) => t.id));
  const children = new Map<string | null, Topic[]>();
  for (const t of topics) {
    // Pai ausente da lista (inconsistência) vira raiz para o tema não sumir.
    const key = t.parentId && ids.has(t.parentId) ? t.parentId : null;
    const arr = children.get(key) ?? [];
    arr.push(t);
    children.set(key, arr);
  }
  const out: TopicRow[] = [];
  const visit = (parent: string | null, depth: number) => {
    const list = (children.get(parent) ?? []).sort(
      (a, b) => a.position - b.position || a.name.localeCompare(b.name, 'pt-BR'),
    );
    for (const topic of list) {
      out.push({ topic, depth });
      visit(topic.id, depth + 1);
    }
  };
  visit(null, 0);
  return out;
}

/** Ids do tema e de todos os seus descendentes. */
export function descendantIds(topics: Topic[], id: string): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const t of topics) {
      if (t.parentId && out.has(t.parentId) && !out.has(t.id)) {
        out.add(t.id);
        grew = true;
      }
    }
  }
  return out;
}
