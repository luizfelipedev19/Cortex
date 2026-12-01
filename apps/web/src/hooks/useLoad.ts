import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/client';

const MESSAGES: Record<string, string> = {
  topic_has_children: 'Este tema tem subtemas. Remova ou mova os subtemas antes de excluí-lo.',
  invalid_parent:
    'Pai inválido: precisa ser da mesma trilha e não pode ser o próprio tema nem um descendente.',
  invalid_timezone: 'Fuso horário inválido.',
  cloze_without_deletions: 'Um card cloze precisa de ao menos uma lacuna, como {{c1::resposta}}.',
  too_many_cloze_deletions: 'Um card cloze pode ter no máximo 100 lacunas diferentes.',
  empty_side: 'Preencha a frente (e o verso, em cards reversíveis).',
  type_immutable: 'O tipo do card não pode ser alterado depois de criado.',
  item_not_reviewable: 'Este card não está mais disponível para revisão.',
  item_not_due: 'Este card já foi respondido hoje.',
  stale_item: 'Este card já foi respondido em outro lugar.',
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
