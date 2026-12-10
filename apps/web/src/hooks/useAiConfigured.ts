import { useEffect } from 'react';
import { getAiSettings } from '../api/ai';
import { useLoad } from './useLoad';

export const AI_CHANGED_EVENT = 'cortexo:ai-changed';

/** Se a conta tem credencial de IA. Atualiza sozinho quando ela é salva ou removida em Configurações. */
export function useAiConfigured(): boolean | null {
  const { data, reload } = useLoad((s) => getAiSettings(s), []);
  useEffect(() => {
    const on = () => reload();
    window.addEventListener(AI_CHANGED_EVENT, on);
    return () => window.removeEventListener(AI_CHANGED_EVENT, on);
  }, [reload]);
  return data ? data.configured : null;
}
