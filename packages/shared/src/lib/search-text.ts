// Normalização para busca: sem acento, minúscula, espaços colapsados.
// Regex só com quantificadores simples (tempo linear, sem backtracking).
export function normalizeSearch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
