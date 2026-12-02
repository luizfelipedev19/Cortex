import type { ImportReport } from '@cortex/shared';
import { IMPORT_CODE_MESSAGES } from '../messages/importCodes';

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
