import { describe, expect, it } from 'vitest';
import type { ImportReport } from '@cortex/shared';
import { buildImportReportView, describeCode } from './importReportView';

const base: ImportReport = {
  dryRun: true,
  valid: true,
  total: 2,
  created: 0,
  truncated: false,
  errors: [],
  warnings: [],
  preview: [],
};

describe('describeCode', () => {
  it('traduz códigos conhecidos e cai na mensagem do servidor ou no código', () => {
    expect(describeCode('options_gap', null)).toMatch(/contíguas/);
    expect(describeCode('xyz', 'texto do servidor')).toBe('texto do servidor');
    expect(describeCode('xyz', null)).toContain('xyz');
  });
});

describe('buildImportReportView', () => {
  it('relatório válido permite confirmar', () => {
    const v = buildImportReportView(base);
    expect(v.canConfirm).toBe(true);
    expect(v.summary).toBe('2 de 2 questões válidas.');
  });

  it('erros bloqueiam a confirmação; linha 0 vira "Arquivo"; truncamento é indicado', () => {
    const v = buildImportReportView({
      ...base,
      valid: false,
      truncated: true,
      errors: [
        { row: 0, field: null, code: 'invalid_json', message: null },
        { row: 3, field: 'option2', code: 'options_gap', message: null },
      ],
    });
    expect(v.canConfirm).toBe(false);
    expect(v.errorRows[0]).toMatchObject({ row: 'Arquivo', field: '—' });
    expect(v.errorRows[1]).toMatchObject({ row: '3', field: 'option2', code: 'options_gap' });
    expect(v.errorsNote).toBe('Mostrando os primeiros 2 erros.');
    expect(v.summary).toMatch(/Nada foi gravado/);
  });

  it('avisos de duplicata não bloqueiam; criadas pluraliza', () => {
    const v = buildImportReportView({
      ...base,
      warnings: [{ row: 2, code: 'duplicate_in_file', questionId: null }],
    });
    expect(v.canConfirm).toBe(true);
    expect(v.warningRows[0]!.text).toMatch(/repetido/);
    expect(buildImportReportView({ ...base, dryRun: false, created: 1 }).summary).toBe('1 questão criada.');
    expect(buildImportReportView({ ...base, dryRun: false, created: 5 }))
      .toMatchObject({ summary: '5 questões criadas.', canConfirm: false });
  });
});
