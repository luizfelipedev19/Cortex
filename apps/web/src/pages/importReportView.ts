import type { ImportReport } from '@cortex/shared';

/** Códigos de erro/aviso da importação em pt-BR (também usados por errorText). */
export const IMPORT_CODE_MESSAGES: Record<string, string> = {
  file_too_large: 'O arquivo passa do limite de 5 MB.',
  too_many_rows: 'O arquivo tem mais de 5000 questões.',
  invalid_json: 'O arquivo não é um JSON válido (ou está truncado).',
  unsupported_version: 'Versão do formato não suportada. Use "version": 1.',
  unterminated_quote: 'Há uma aspa sem fechar no CSV.',
  too_many_fields: 'Um registro do CSV tem campos demais.',
  unknown_column: 'Coluna desconhecida no cabeçalho do CSV.',
  missing_column: 'Falta uma coluna obrigatória no cabeçalho do CSV.',
  options_gap: 'As opções precisam ser contíguas a partir de option1, sem buracos.',
  topic_not_found: 'Tema não encontrado nesta trilha. Temas não são criados automaticamente.',
  topic_ambiguous: 'Mais de um tema com esse nome na trilha. Use o caminho "Pai > Filho" ou o topic_id.',
  duplicate_existing: 'Enunciado igual ao de uma questão que já existe.',
  duplicate_in_file: 'Enunciado repetido dentro do próprio arquivo.',
  // Validações por item (CSV e JSON)
  invalid_options: 'Opções inválidas para o tipo (quantidade ou número de corretas).',
  invalid_type: 'Tipo inválido. Use single, multiple, true_false ou essay.',
  invalid_correct: 'Valor inválido em "correct".',
  invalid_number: 'Número inválido.',
  extra_cells: 'O registro tem mais células do que o cabeçalho.',
  missing_correct_answer: 'Falta a resposta (verdadeiro/falso) da questão.',
  missing_answer: 'Falta a resposta modelo da questão dissertativa.',
  too_small: 'Valor curto demais ou vazio.',
  too_big: 'Valor grande demais.',
  invalid_value: 'Valor não permitido.',
  invalid_format: 'Formato inválido.',
};

export interface ErrorRow {
  key: string;
  row: string;
  field: string;
  code: string;
  text: string;
}

export interface WarningRow {
  key: string;
  row: string;
  text: string;
}

export interface ImportReportView {
  summary: string;
  errorRows: ErrorRow[];
  errorsNote: string | null;
  warningRows: WarningRow[];
  preview: { row: number; type: ImportReport['preview'][number]['type']; preview: string; tags: string[] }[];
  canConfirm: boolean;
  created: number;
}

export function describeCode(code: string, message: string | null): string {
  return IMPORT_CODE_MESSAGES[code] ?? message ?? `Erro (${code}).`;
}

const rowLabel = (row: number) => (row === 0 ? 'Arquivo' : String(row));

export function buildImportReportView(report: ImportReport): ImportReportView {
  const errorRows = report.errors.map((e, i) => ({
    key: `${i}`,
    row: rowLabel(e.row),
    field: e.field ?? '—',
    code: e.code,
    text: describeCode(e.code, e.message),
  }));
  const summary =
    report.created > 0
      ? `${report.created} ${report.created === 1 ? 'questão criada' : 'questões criadas'}.`
      : report.valid
        ? `${report.total} de ${report.total} questões válidas.`
        : `Há erros no arquivo (${report.total} ${report.total === 1 ? 'questão lida' : 'questões lidas'}). Nada foi gravado.`;
  return {
    summary,
    errorRows,
    errorsNote: report.truncated ? `Mostrando os primeiros ${report.errors.length} erros.` : null,
    warningRows: report.warnings.map((w, i) => ({
      key: `${i}`,
      row: rowLabel(w.row),
      text: describeCode(w.code, null),
    })),
    preview: report.preview,
    canConfirm: report.dryRun && report.valid && report.errors.length === 0,
    created: report.created,
  };
}
