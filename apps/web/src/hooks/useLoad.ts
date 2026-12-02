import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/client';
import { IMPORT_CODE_MESSAGES } from '../pages/importReportView';

const MESSAGES: Record<string, string> = {
  topic_has_children: 'Este tema tem subtemas. Remova ou mova os subtemas antes de excluí-lo.',
  invalid_parent:
    'Pai inválido: precisa ser da mesma trilha e não pode ser o próprio tema nem um descendente.',
  invalid_timezone: 'Fuso horário inválido.',
  cloze_without_deletions: 'Um card cloze precisa de ao menos uma lacuna, como {{c1::resposta}}.',
  too_many_cloze_deletions: 'Um card cloze pode ter no máximo 100 lacunas diferentes.',
  empty_side: 'Preencha a frente (e o verso, em cards reversíveis).',
  type_immutable: 'O tipo não pode ser alterado depois de criado.',
  invalid_options: 'Opções inválidas para este tipo de questão.',
  invalid_option_id: 'Alguma opção não pertence mais a esta questão. Recarregue a página.',
  invalid_note: 'A nota de origem não existe mais.',
  invalid_topic: 'O tema escolhido não existe mais.',
  empty_statement: 'Preencha o enunciado.',
  empty_option: 'Preencha o texto de todas as opções (ou remova as vazias).',
  empty_answer: 'Preencha a resposta modelo.',
  too_few_options: 'Use ao menos 2 opções.',
  too_many_options: 'Use no máximo 10 opções.',
  single_needs_one_correct: 'Marque exatamente 1 opção como correta.',
  multiple_correct_range: 'Marque ao menos 2 opções como corretas e deixe ao menos 1 incorreta.',
  invalid_weight: 'O peso deve ser um número inteiro de 1 a 100.',
  invalid_year: 'O ano deve estar entre 1900 e 2100.',
  item_not_reviewable: 'Este card não está mais disponível para revisão.',
  item_not_due: 'Este card já foi respondido hoje.',
  stale_item: 'Este card já foi respondido em outro lugar.',
  question_changed: 'A questão foi editada depois que você a abriu.',
  attempt_conflict: 'Esta tentativa já foi usada em outra questão. Tente de novo.',
  invalid_selection: 'A seleção contém opções que não pertencem a esta questão.',
  empty_selection: 'Selecione ao menos uma opção.',
  self_assessment_required: 'Diga se você acertou ou errou.',
  ...IMPORT_CODE_MESSAGES,
  not_found: 'Item não encontrado.',
  network_error: 'Sem conexão com o servidor. Tente novamente.',
};

export function errorText(err: unknown): string {
  if (err instanceof ApiError) {
    const known = MESSAGES[err.error];
    if (known) return known;
    if (err.status === 400) return 'Dados inválidos. Revise os campos.';
    if (err.status === 404) return 'Item não encontrado.';
  }
  return 'Algo deu errado. Tente novamente.';
}

/** Carrega dados com cancelamento; recarrega quando `deps` mudam ou `reload()` é chamado. */
export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | undefined>();
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    loadRef
      .current(ctrl.signal)
      .then((d) => {
        if (!ctrl.signal.aborted) setData(d);
      })
      .catch((e: unknown) => {
        if (!ctrl.signal.aborted) setError(e);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, reload };
}
