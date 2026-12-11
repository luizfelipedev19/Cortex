import { ApiError } from '../api/client';

const MESSAGES: Record<string, string> = {
  ai_not_configured: 'Cadastre sua chave de IA em Configurações para usar este recurso.',
  ai_key_unreadable: 'Não foi possível ler a chave salva. Cadastre-a de novo em Configurações.',
  ai_auth: 'O provedor recusou a chave. Confira se ela está correta e ativa.',
  ai_model_not_found: 'O provedor não encontrou esse modelo ou endereço. Confira o nome do modelo.',
  ai_rate_limited: 'O provedor limitou as chamadas (cota gratuita). Espere um pouco e tente de novo.',
  ai_bad_request: 'O provedor recusou o pedido. Confira o modelo e o endereço.',
  ai_provider_error: 'O provedor de IA está com problema agora. Tente de novo em instantes.',
  ai_unreachable: 'Não foi possível falar com o provedor. Confira o endereço e tente de novo.',
  ai_timeout: 'O provedor demorou mais de 3 minutos para responder. Tente de novo (as questões já geradas ficam na tela), gere menos por vez ou use um modelo mais rápido.',
  ai_reasoning_cut: 'O modelo gastou todo o limite raciocinando e não respondeu. Escolha outro modelo (de preferência um “instruct” sem raciocínio) em Configurações.',
  ai_bad_response: 'A IA respondeu em um formato inesperado. Tente de novo (às vezes outro modelo ajuda).',
  ai_invalid_endpoint: 'Esse endereço não é permitido. Use o endereço HTTPS público do provedor.',
  note_too_short: 'A nota é muito curta para gerar cards. Escreva um pouco mais.',
  api_key_required: 'Informe a chave de API.',
  no_exam_date: 'Defina a data da prova da trilha antes de gerar o cronograma.',
  exam_in_past: 'A data da prova já passou.',
  plan_out_of_range: 'Nenhum item do cronograma cabe no período válido.',
};

/** Texto legível para um erro das telas de IA. */
export function aiErrorText(err: unknown): string {
  if (err instanceof ApiError) {
    const known = MESSAGES[err.error];
    if (known) return err.detail ? `${known} Provedor: “${err.detail}”` : known;
    if (err.status === 429) return 'Muitas tentativas. Aguarde um minuto.';
    if (err.status === 400) return 'Confira os campos: algum dado é inválido.';
  }
  return 'Não foi possível concluir. Tente novamente.';
}
