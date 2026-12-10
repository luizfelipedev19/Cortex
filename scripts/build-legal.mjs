// Gera as páginas legais da landing (apps/landing/privacidade.html e termos.html) a partir da fonte única do app:
// apps/web/src/lib/legalContent.ts. Rode `pnpm legal:build` sempre que o texto mudar.
// Usa a remoção de tipos do Node (>= 22.18): os arquivos importados têm só dados e funções puras.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { LEGAL, PRIVACY, TERMS } from '../apps/web/src/lib/legalContent.ts';
import { inlineToHtml } from '../apps/web/src/lib/legalFormat.ts';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'landing');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function blocks(list) {
  return list
    .map((b) => {
      if ('p' in b) return `<p>${inlineToHtml(b.p)}</p>`;
      if ('ul' in b) return `<ul>${b.ul.map((li) => `<li>${inlineToHtml(li)}</li>`).join('')}</ul>`;
      return `<h3>${esc(b.h3)}</h3>`;
    })
    .join('\n');
}

function page(doc, file, otherFile, otherLabel) {
  const toc = doc.sections.map((s) => `<li><a href="#${s.id}">${esc(s.title.replace(/^\d+\.\s*/, ''))}</a></li>`).join('');
  const body = doc.sections.map((s) => `<section id="${s.id}"><h2>${esc(s.title)}</h2>\n${blocks(s.blocks)}</section>`).join('\n');
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(doc.title)} · ${LEGAL.product}</title>
<meta name="robots" content="index,follow" />
<link rel="icon" type="image/svg+xml" href="favicon.svg" />
<link href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&family=Lexend:wght@700;900&display=swap" rel="stylesheet" />
<style>
  :root { --ink:#17132f; --ink-2:#4f4a78; --bg:#f7f5ff; --line:#e1dcf7; --violet:#5b4bdb; }
  * { box-sizing: border-box; }
  body { margin:0; font-family:'Atkinson Hyperlegible', system-ui, sans-serif; font-size:1.0625rem; line-height:1.7; color:var(--ink); background:var(--bg); }
  header { border-bottom:2px solid var(--line); background:#fff; }
  .bar { width:min(860px,100% - 2.5rem); margin:0 auto; padding:.9rem 0; display:flex; align-items:center; justify-content:space-between; gap:1rem; }
  .brand { font:900 1.4rem 'Lexend', system-ui, sans-serif; letter-spacing:-.04em; text-decoration:none; color:inherit; }
  main { width:min(860px,100% - 2.5rem); margin:0 auto; padding:2.5rem 0 4rem; }
  h1 { font:900 clamp(2rem,5vw,2.8rem) 'Lexend', system-ui, sans-serif; letter-spacing:-.03em; line-height:1.1; margin:0 0 .5rem; }
  h2 { font:800 1.35rem 'Lexend', system-ui, sans-serif; letter-spacing:-.02em; margin:2rem 0 .5rem; }
  h3 { font-size:1.1rem; margin:1rem 0 .25rem; }
  .muted { color:var(--ink-2); }
  nav.toc { background:#fff; border:2px solid var(--line); border-radius:16px; padding:1rem 1.5rem; margin:1.5rem 0; }
  nav.toc ol { columns:2; column-gap:2rem; margin:0; padding-left:1.2rem; }
  li { margin:.3rem 0; }
  a { color:var(--violet); }
  section { scroll-margin-top:1rem; }
  mark.todo { background:#fff1a8; color:#3a2e00; padding:0 .25em; border-radius:4px; font-weight:700; }
  footer { border-top:2px solid var(--line); padding:1.5rem 0 3rem; color:var(--ink-2); }
  @media (max-width:560px) { nav.toc ol { columns:1; } }
</style>
</head>
<body>
<header><div class="bar"><a class="brand" href="index.html">${LEGAL.product}</a><a href="index.html">← Voltar ao início</a></div></header>
<main>
<h1>${esc(doc.title)}</h1>
<p class="muted">${LEGAL.product} · versão de ${LEGAL.updatedLabel}</p>
<p>${esc(doc.intro)}</p>
<nav class="toc" aria-label="Índice"><ol>${toc}</ol></nav>
${body}
</main>
<footer><div class="bar"><span>Veja também: <a href="${otherFile}">${otherLabel}</a></span><a href="index.html#lgpd">Resumo da LGPD</a></div></footer>
</body>
</html>
`;
  writeFileSync(join(out, file), html);
  console.log('gerado', file, `(${doc.sections.length} seções)`);
}

page(PRIVACY, 'privacidade.html', 'termos.html', 'Termos de Uso');
page(TERMS, 'termos.html', 'privacidade.html', 'Política de Privacidade');
