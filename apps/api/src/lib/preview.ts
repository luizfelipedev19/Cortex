const PREVIEW_LEN = 160;

// Texto puro e curto de um markdown, para listagens (sem markdown).
// Só os primeiros caracteres importam; truncar antes das regexes evita custo quadrático em entradas hostis
// (ex.: '<' ou '[' repetidos), que casam em O(n) por posição.
const PREVIEW_INPUT_MAX = 4000;

export function markdownPreview(md: string): string {
  return md
    .slice(0, PREVIEW_INPUT_MAX)
    .replace(/```[^\n]*\n?/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, PREVIEW_LEN);
}
