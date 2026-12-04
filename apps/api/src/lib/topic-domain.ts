// Domínio efetivo: o do próprio tema ou o do ancestral mais próximo que tenha um (null se nenhum).
export function effectiveDomainMap(
  topics: { id: string; parentId: string | null; domainId: string | null }[],
): Map<string, string | null> {
  const byId = new Map(topics.map((t) => [t.id, t]));
  const out = new Map<string, string | null>();
  for (const t of topics) {
    const visited = new Set<string>();
    let cur: (typeof topics)[number] | undefined = t;
    let found: string | null = null;
    // Set de visitados: termina mesmo se houver ciclo pré-existente nos dados.
    while (cur && !visited.has(cur.id)) {
      if (cur.domainId) {
        found = cur.domainId;
        break;
      }
      visited.add(cur.id);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    out.set(t.id, found);
  }
  return out;
}
