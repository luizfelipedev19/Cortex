const KEY = 'cortex.train.queue';

/** Intercala as listas (uma por tema) para que o treino alterne entre os pontos fracos, sem repetir ids. */
export function interleave(lists: string[][], size: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; out.length < size; i++) {
    let any = false;
    for (const list of lists) {
      const id = list[i];
      if (id === undefined) continue;
      any = true;
      if (!seen.has(id) && out.length < size) {
        seen.add(id);
        out.push(id);
      }
    }
    if (!any) break;
  }
  return out;
}

export function saveQueue(ids: string[]): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    /* sem armazenamento: o treino só não encadeia as questões */
  }
}

export function loadQueue(): string[] {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function clearQueue(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nada a limpar */
  }
}

/** Posição da questão na fila e a próxima (null no fim); null quando a questão não faz parte do treino. */
export function queuePosition(queue: string[], id: string): { index: number; total: number; next: string | null } | null {
  const index = queue.indexOf(id);
  if (index < 0) return null;
  return { index, total: queue.length, next: queue[index + 1] ?? null };
}
