// CSV (RFC 4180) por scanner de estados: uma passagem, sem regex, sem backtracking.

export type CsvDelimiter = ',' | ';';

export type CsvParseResult =
  | { ok: true; records: { line: number; cells: string[] }[] }
  | { ok: false; error: 'unterminated_quote' | 'too_many_records' | 'too_many_fields'; line: number };

export function parseCsv(
  text: string,
  opts: { delimiter?: CsvDelimiter; maxRecords: number; maxFields: number },
): CsvParseResult {
  const delimiter = opts.delimiter ?? ',';
  const n = text.length;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const records: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cur = '';
  let line = 1;
  let recLine = 1;
  let inQuotes = false;
  let fieldStart = true;
  // Registro "vazio" = linha sem aspas nem delimitador; é ignorado.
  let hasContent = false;

  const endRecord = (): 'too_many_records' | 'too_many_fields' | null => {
    cells.push(cur);
    if (cells.length > opts.maxFields) return 'too_many_fields';
    if (!(cells.length === 1 && cur === '' && !hasContent)) {
      if (records.length >= opts.maxRecords) return 'too_many_records';
      records.push({ line: recLine, cells });
    }
    cells = [];
    cur = '';
    fieldStart = true;
    hasContent = false;
    return null;
  };

  while (i < n) {
    const c = text[i] as string;
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i += 2;
        } else {
          inQuotes = false;
          i++;
        }
      } else {
        if (c === '\n') line++;
        cur += c;
        i++;
      }
      continue;
    }
    if (c === '"' && fieldStart) {
      inQuotes = true;
      fieldStart = false;
      hasContent = true;
      i++;
    } else if (c === delimiter) {
      cells.push(cur);
      if (cells.length > opts.maxFields) return { ok: false, error: 'too_many_fields', line: recLine };
      cur = '';
      fieldStart = true;
      hasContent = true;
      i++;
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      i++;
      const err = endRecord();
      if (err) return { ok: false, error: err, line: recLine };
      line++;
      recLine = line;
    } else {
      cur += c;
      fieldStart = false;
      i++;
    }
  }

  if (inQuotes) return { ok: false, error: 'unterminated_quote', line: recLine };
  if (cur !== '' || cells.length > 0 || hasContent) {
    const err = endRecord();
    if (err) return { ok: false, error: err, line: recLine };
  }
  return { ok: true, records };
}

/** Todos os campos entre aspas, `"` -> `""`, terminador CRLF incluído. */
export function serializeCsvRow(cells: string[], delimiter: CsvDelimiter): string {
  let out = '';
  for (let k = 0; k < cells.length; k++) {
    if (k > 0) out += delimiter;
    out += '"' + (cells[k] as string).split('"').join('""') + '"';
  }
  return out + '\r\n';
}

/** Delimitador mais frequente fora de aspas; empate -> ','. */
export function detectDelimiter(headerLine: string): CsvDelimiter {
  let commas = 0;
  let semis = 0;
  let inQuotes = false;
  for (let i = 0; i < headerLine.length; i++) {
    const c = headerLine[i];
    if (c === '"') inQuotes = !inQuotes;
    else if (!inQuotes) {
      if (c === ',') commas++;
      else if (c === ';') semis++;
    }
  }
  return semis > commas ? ';' : ',';
}

const FORMULA_TRIGGERS = '=+-@\t\r';

// Pula os `'` iniciais e diz se o próximo caractere é gatilho de fórmula.
// Considerar a sequência de apóstrofos (e não só o primeiro) é o que torna a ida e volta exata:
// "'=a" vira "''=a" e volta a "'=a"; "'a" nunca é alterada.
function leadingApostrophesThenTrigger(cell: string): boolean {
  let i = 0;
  while (cell[i] === "'") i++;
  const c = cell[i];
  return c !== undefined && FORMULA_TRIGGERS.includes(c);
}

export function escapeFormula(cell: string): string {
  return leadingApostrophesThenTrigger(cell) ? "'" + cell : cell;
}

export function unescapeFormula(cell: string): string {
  return cell[0] === "'" && leadingApostrophesThenTrigger(cell) ? cell.slice(1) : cell;
}
