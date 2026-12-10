export interface RoutinePart {
  label: string;
  minutes: number;
  /** Rota do app onde isso se faz. */
  to: string;
}

export interface Method {
  routine: RoutinePart[];
  tips: string[];
}

const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

/**
 * Monta a rotina diária e as dicas por regras (sem IA): a divisão do tempo depende de haver prova e de quanto falta,
 * e as dicas dependem do tempo diário disponível.
 */
export function buildMethod(input: { minutes: number; daysToExam: number | null }): Method {
  const { minutes, daysToExam } = input;
  const near = daysToExam !== null && daysToExam <= 21;
  // Com prova perto o peso vai para questões; sem prova, para ler e fixar.
  const split = near ? { cards: 0.25, questions: 0.5, notes: 0.1, errors: 0.15 } : daysToExam !== null ? { cards: 0.3, questions: 0.35, notes: 0.25, errors: 0.1 } : { cards: 0.3, questions: 0.25, notes: 0.4, errors: 0.05 };
  const parts: RoutinePart[] = [
    { label: 'Revisar flashcards', minutes: round5(minutes * split.cards), to: '/review' },
    { label: 'Resolver questões', minutes: round5(minutes * split.questions), to: '/exercises' },
    { label: 'Ler e anotar (nota nova ou revisão)', minutes: round5(minutes * split.notes), to: '/notes/new' },
    { label: 'Caderno de erros', minutes: round5(minutes * split.errors), to: '/questions?situacao=missed' },
  ];
  // Ajusta o arredondamento para a soma bater com o tempo diário: a diferença sai/entra na maior parte.
  const diff = minutes - parts.reduce((n, p) => n + p.minutes, 0);
  const biggest = parts.reduce((a, b) => (b.minutes > a.minutes ? b : a));
  biggest.minutes = Math.max(5, biggest.minutes + diff);

  const tips: string[] = [];
  if (minutes < 30) tips.push('Com pouco tempo, todo dia vale mais do que um dia longo: faça só revisão e questões.');
  else if (minutes >= 90) tips.push('Divida em dois blocos com pausa de 10 minutos: a atenção cai depois de uns 50.');
  else tips.push('Faça o bloco de revisão primeiro: é o que mais rende por minuto.');
  if (daysToExam === null) tips.push('Sem data de prova, defina uma meta por semana (ex.: 1 nota nova e 20 questões).');
  else if (daysToExam <= 14) tips.push('Nas últimas duas semanas, faça um simulado a cada 3 dias e revise só o que errou.');
  else if (daysToExam <= 60) tips.push('Faça um simulado por semana para saber onde está e ajustar o cronograma.');
  else tips.push('Ainda há tempo: construa a base primeiro e deixe os simulados para os últimos dois meses.');
  tips.push('Se atrasar, use "Reorganizar nos próximos dias" no cronograma em vez de acumular tarefas.');
  return { routine: parts, tips };
}
