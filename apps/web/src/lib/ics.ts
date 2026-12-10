import type { PlanItem } from '@cortex/shared';

const KIND_ICON: Record<PlanItem['kind'], string> = { study: '📖', review: '🔁', mock: '📝' };
const KIND_LABEL: Record<PlanItem['kind'], string> = { study: 'Estudo', review: 'Revisão', mock: 'Simulado' };

/** Escapa texto para um valor iCalendar (RFC 5545): barra, ponto e vírgula, vírgula e quebras de linha. */
export function escapeIcs(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Linhas de até 75 bytes (UTF-8), continuadas com um espaço; nunca corta no meio de um caractere. */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > limit) {
      out.push(cur);
      cur = '';
      bytes = 0;
      limit = 74; // o espaço da continuação conta
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const compact = (day: string) => day.replace(/-/g, '');

function nextDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

/** Arquivo .ics com um evento de dia inteiro por tarefa do cronograma. `now` é injetável para testes. */
export function planToIcs(items: PlanItem[], calendarName: string, now: Date = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Cortexo//Cronograma//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcs(calendarName)}`,
  ];
  for (const i of items) {
    const minutes = i.minutes >= 60 ? `${Math.floor(i.minutes / 60)} h${i.minutes % 60 ? ` ${i.minutes % 60} min` : ''}` : `${i.minutes} min`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${i.id}@cortexo`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(i.date)}`,
      `DTEND;VALUE=DATE:${compact(nextDay(i.date))}`,
      `SUMMARY:${escapeIcs(`${KIND_ICON[i.kind]} ${i.title}${i.doneAt ? ' ✓' : ''}`)}`,
      `DESCRIPTION:${escapeIcs(`${KIND_LABEL[i.kind]} · ${minutes}\nCortexo`)}`,
      `CATEGORIES:${escapeIcs(KIND_LABEL[i.kind])}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/** Dispara o download de um arquivo de texto no navegador. */
export function downloadText(fileName: string, mime: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
