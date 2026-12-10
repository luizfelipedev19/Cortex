export interface TopicWindow {
  topicId: string;
  name: string;
  /** Últimos 7 dias. */
  attemptsNow: number;
  correctNow: number;
  /** Os 7 dias anteriores. */
  attemptsPrev: number;
  correctPrev: number;
}

export type ActionTone = 'warn' | 'ok' | 'tip';

export interface DiagnosisAction {
  id: string;
  tone: ActionTone;
  title: string;
  detail: string;
  /** Rota do app que resolve a ação. */
  href: string;
}

export interface DiagnosisInput {
  topics: TopicWindow[];
  /** Dias com estudo nos últimos 7. */
  activeDays: number;
  overdueTasks: number;
}

const pct = (ok: number, total: number) => (total > 0 ? Math.round((ok / total) * 100) : 0);
const MAX_ACTIONS = 4;

/**
 * Diagnóstico da semana só com estatística: aponta os temas fracos, o que melhorou, a constância e o atraso,
 * sempre com um próximo passo (uma rota do app). Nada de IA.
 */
export function diagnose(input: DiagnosisInput): DiagnosisAction[] {
  const out: DiagnosisAction[] = [];

  // Fracos: 14 dias, ao menos 5 respostas, aproveitamento abaixo de 70% e 3 erros ou mais.
  const weak = input.topics
    .map((t) => {
      const attempts = t.attemptsNow + t.attemptsPrev;
      const wrong = attempts - (t.correctNow + t.correctPrev);
      return { t, attempts, wrong, acc: pct(t.correctNow + t.correctPrev, attempts) };
    })
    .filter((x) => x.attempts >= 5 && x.acc < 70 && x.wrong >= 3)
    .sort((a, b) => b.wrong - a.wrong || a.acc - b.acc)
    .slice(0, 2);
  for (const w of weak) {
    out.push({
      id: `weak:${w.t.topicId}`,
      tone: 'warn',
      title: `Reforce “${w.t.name}”`,
      detail: `${w.wrong} erros em ${w.attempts} respostas nos últimos 14 dias (${w.acc}% de acerto). Refaça as questões que errou.`,
      href: `/questions?topicId=${w.t.topicId}&situacao=missed`,
    });
  }

  if (input.overdueTasks > 0) {
    out.push({
      id: 'overdue',
      tone: 'warn',
      title: `${input.overdueTasks} ${input.overdueTasks === 1 ? 'tarefa atrasada' : 'tarefas atrasadas'}`,
      detail: 'Reorganize no cronograma para não acumular.',
      href: '/plan',
    });
  }

  // Melhora: aproveitamento subiu 15 pontos ou mais, com volume nas duas semanas.
  const better = input.topics
    .filter((t) => t.attemptsNow >= 5 && t.attemptsPrev >= 5)
    .map((t) => ({ t, gain: pct(t.correctNow, t.attemptsNow) - pct(t.correctPrev, t.attemptsPrev) }))
    .filter((x) => x.gain >= 15)
    .sort((a, b) => b.gain - a.gain)[0];
  if (better) {
    out.push({
      id: `better:${better.t.topicId}`,
      tone: 'ok',
      title: `Você melhorou em “${better.t.name}”`,
      detail: `O acerto subiu ${better.gain} pontos em relação à semana passada. Continue assim.`,
      href: `/questions?topicId=${better.t.topicId}`,
    });
  }

  if (input.activeDays <= 2) {
    out.push({
      id: 'consistency',
      tone: 'tip',
      title: input.activeDays === 0 ? 'Sem estudo nesta semana' : `Você estudou em ${input.activeDays} ${input.activeDays === 1 ? 'dia' : 'dias'} nesta semana`,
      detail: 'Sessões curtas e frequentes rendem mais do que uma longa. Tente 4 dias, 20 minutos por vez.',
      href: '/session',
    });
  } else if (input.activeDays >= 6) {
    out.push({ id: 'consistency', tone: 'ok', title: `Constância de ${input.activeDays} dias`, detail: 'Estudar quase todo dia é o que mais fixa. Cuide também do descanso.', href: '/progress' });
  }

  if (!out.some((a) => a.tone === 'warn') && input.topics.reduce((n, t) => n + t.attemptsNow + t.attemptsPrev, 0) < 5) {
    out.push({ id: 'no-data', tone: 'tip', title: 'Responda algumas questões', detail: 'Com pelo menos 5 respostas num tema, o Cortexo aponta onde você mais erra.', href: '/exercises' });
  }

  const order = { warn: 0, ok: 1, tip: 2 } as const;
  return out.sort((a, b) => order[a.tone] - order[b.tone]).slice(0, MAX_ACTIONS);
}
