import { describe, expect, it } from 'vitest';
import { estimateExamCost, formatTokens, formatUsd } from './examCost';
import { modelAdvice } from './aiModels';
import { EXAM_PROMPT_EXAMPLES } from './examPrompts';

describe('estimateExamCost', () => {
  it('conta chamadas em lotes de 5 por seção', () => {
    const e = estimateExamCost([20, 10, 5]);
    expect(e.questions).toBe(35);
    expect(e.calls).toBe(4 + 2 + 1);
    expect(e.outputTokens).toBe(35 * 420);
    expect(e.usd).toBeNull();
  });

  it('calcula o valor quando os preços foram informados', () => {
    const e = estimateExamCost([10], { inPerM: 2, outPerM: 10 });
    // 2 chamadas: 3000 tokens de entrada e 4200 de saída
    expect(e.usd).toBeCloseTo((3000 / 1e6) * 2 + (4200 / 1e6) * 10, 6);
  });

  it('ignora quantidades inválidas e formata os números', () => {
    expect(estimateExamCost([0, -3, Number.NaN]).questions).toBe(0);
    expect(formatTokens(950)).toBe('950');
    expect(formatTokens(14700)).toBe('14,7 mil');
    expect(formatUsd(0.004)).toContain('menos de');
    expect(formatUsd(1.5)).toBe('US$ 1,50');
  });
});

describe('modelAdvice', () => {
  it('reconhece modelos pequenos e fortes pelo nome', () => {
    for (const m of ['gpt-5-mini', 'gpt-4o-mini', 'claude-haiku-5-5', 'gemini-2.0-flash', 'llama-3.1-8b-instruct']) expect(modelAdvice(m).tier).toBe('light');
    for (const m of ['gpt-5.2', 'gpt-4.1', 'claude-sonnet-5-5', 'gemini-2.5-pro', 'meta/llama-3.3-70b-instruct']) expect(modelAdvice(m).tier).toBe('strong');
    expect(modelAdvice('meu-modelo-x').tier).toBe('unknown');
    expect(modelAdvice(null).tier).toBe('unknown');
  });
});

describe('exemplos de pedido', () => {
  it('cabem no limite do servidor e trazem números claros', () => {
    for (const ex of EXAM_PROMPT_EXAMPLES) {
      expect(ex.prompt.length).toBeGreaterThan(40);
      expect(ex.prompt.length).toBeLessThanOrEqual(4000);
      expect(ex.prompt).toMatch(/\d+ (questões|afirmativas)/);
    }
  });
});
