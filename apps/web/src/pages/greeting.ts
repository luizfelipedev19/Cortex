const MESSAGES = [
  'Pequenos passos todos os dias levam longe.',
  'Constância vence intensidade. Faça o de hoje.',
  'Revisar hoje é lembrar amanhã.',
  'Foco em um assunto de cada vez.',
  'Você não precisa estar motivado para começar, só começar.',
  'Cada revisão fortalece o que você já sabe.',
  'Errar no treino é acertar na prova.',
  'Vinte minutos focados valem mais que horas distraídas.',
  'O progresso é feito de dias comuns bem aproveitados.',
  'Sua versão de daqui a um mês agradece o estudo de hoje.',
];

export function greetingFor(now: Date): string {
  const h = now.getHours();
  if (h < 5) return 'Boa madrugada';
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
}

/** Muda uma vez por dia (estável durante o dia, para não "piscar" a cada visita à home). */
export function motivationFor(now: Date): string {
  const day = Math.floor(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000,
  );
  return MESSAGES[day % MESSAGES.length] ?? MESSAGES[0]!;
}
