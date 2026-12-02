import { createHash } from 'node:crypto';
import { normalizeSearch } from '@cortex/shared';
import { markdownPreview } from './preview.js';

export interface QuestionDerivedInput {
  statementMd: string;
  optionsMd: string[];
  answerMd: string | null | undefined;
  explanationMd: string;
  source: string | null | undefined;
}

// Todo caminho de escrita de questões (create, PATCH, import) deve passar por aqui:
// a busca depende de search_text e a detecção de duplicata de statement_hash.
export function deriveQuestionFields(i: QuestionDerivedInput) {
  return {
    preview: markdownPreview(i.statementMd),
    searchText: normalizeSearch(
      [i.statementMd, ...i.optionsMd, i.answerMd ?? '', i.explanationMd, i.source ?? ''].join(' '),
    ),
    statementHash: createHash('sha256').update(normalizeSearch(i.statementMd)).digest('hex'),
  };
}
