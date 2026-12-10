import type { PlanItem } from '@cortex/shared';

export interface SessionStep {
  id: 'plan' | 'cards' | 'questions' | 'mock' | 'time';
  title: string;
  detail: string;
  /** Destino da etapa; ausente quando ela é feita na própria página. */
  to?: string;
  done: boolean;
  /** Etapas opcionais não impedem "dia concluído". */
  optional: boolean;
}

export interface SessionInput {
  pendingCards: number;
  planItems: PlanItem[];
  /** Tema mais fraco para praticar (o primeiro dos pontos fracos da trilha). */
  weakTopic: { id: string; name: string } | null;
  studiedMs: number;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Monta o roteiro do dia na ordem em que vale a pena estudar. Pura, para ser testável. */
export function buildSessionSteps(input: SessionInput): SessionStep[] {
  const steps: SessionStep[] = [];
  const tasks = input.planItems.filter((i) => i.kind !== 'mock');
  const mock = input.planItems.find((i) => i.kind === 'mock');

  if (tasks.length > 0) {
    const done = tasks.filter((t) => t.doneAt !== null).length;
    steps.push({
      id: 'plan',
      title: 'Tarefas do cronograma',
      detail: `${done} de ${tasks.length} feitas`,
      done: done === tasks.length,
      optional: false,
    });
  }

  steps.push(
    input.pendingCards > 0
      ? {
          id: 'cards',
          title: `Revisar ${plural(input.pendingCards, 'card', 'cards')}`,
          detail: 'Repetição espaçada: o que está para vencer hoje.',
          to: '/review',
          done: false,
          optional: false,
        }
      : {
          id: 'cards',
          title: 'Revisão de cards',
          detail: 'Nenhum card pendente hoje.',
          done: true,
          optional: false,
        },
  );

  if (input.weakTopic) {
    steps.push({
      id: 'questions',
      title: `Praticar questões de ${input.weakTopic.name}`,
      detail: 'Seu ponto mais fraco no momento.',
      to: `/questions?topicId=${input.weakTopic.id}`,
      done: false,
      optional: true,
    });
  }

  if (mock) {
    steps.push({
      id: 'mock',
      title: 'Fazer o simulado de hoje',
      detail: 'Marcado no seu cronograma.',
      to: `/exams/new?trackId=${mock.trackId}`,
      done: mock.doneAt !== null,
      optional: false,
    });
  }

  steps.push({
    id: 'time',
    title: 'Registrar o tempo estudado',
    detail: input.studiedMs > 0 ? 'Já há tempo registrado hoje.' : 'Anote quanto você estudou fora do Cortexo.',
    to: '/study',
    done: input.studiedMs > 0,
    optional: true,
  });
  return steps;
}

/** Próxima etapa obrigatória pendente; se não houver, a primeira opcional pendente com destino. */
export function nextStep(steps: SessionStep[]): SessionStep | null {
  return (
    steps.find((s) => !s.done && !s.optional) ?? steps.find((s) => !s.done && s.optional && s.to) ?? null
  );
}

export const requiredDone = (steps: SessionStep[]): boolean =>
  steps.filter((s) => !s.optional).every((s) => s.done);
