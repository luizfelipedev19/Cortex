import type { Roadmap } from '@cortex/shared';

type Stage = Roadmap['stages'][number];
type Subject = Stage['subjects'][number];
type Topic = Subject['topics'][number];

/** Limites do esquema do servidor: a edição nunca deixa o roadmap passar deles. */
export const LIMITS = { topicsPerSubject: 40, subjectsPerStage: 8, stages: 40, minMinutes: 15, maxMinutes: 600 } as const;

const clampMinutes = (n: number) => Math.min(LIMITS.maxMinutes, Math.max(LIMITS.minMinutes, Math.round(Number.isFinite(n) ? n : 60)));

/** Troca um tópico, assunto ou etapa sem mexer no resto (cópia, nunca altera o original). */
function mapTopic(r: Roadmap, si: number, ui: number, ti: number, fn: (t: Topic) => Topic): Roadmap {
  return {
    ...r,
    stages: r.stages.map((s, i) =>
      i !== si
        ? s
        : { ...s, subjects: s.subjects.map((u, j) => (j !== ui ? u : { ...u, topics: u.topics.map((t, k) => (k === ti ? fn(t) : t)) })) },
    ),
  };
}

export const renameTopic = (r: Roadmap, si: number, ui: number, ti: number, name: string): Roadmap =>
  mapTopic(r, si, ui, ti, (t) => ({ ...t, name }));

export const setTopicMinutes = (r: Roadmap, si: number, ui: number, ti: number, minutes: number): Roadmap =>
  mapTopic(r, si, ui, ti, (t) => ({ ...t, minutes: clampMinutes(minutes) }));

export const renameSubject = (r: Roadmap, si: number, ui: number, name: string): Roadmap => ({
  ...r,
  stages: r.stages.map((s, i) => (i !== si ? s : { ...s, subjects: s.subjects.map((u, j) => (j === ui ? { ...u, name } : u)) })),
});

export const renameStage = (r: Roadmap, si: number, title: string): Roadmap => ({
  ...r,
  stages: r.stages.map((s, i) => (i === si ? { ...s, title } : s)),
});

/** Remove o que ficar vazio: sem tópicos some o assunto; sem assuntos some a etapa. */
function prune(r: Roadmap): Roadmap {
  return {
    ...r,
    stages: r.stages
      .map((s) => ({ ...s, subjects: s.subjects.filter((u) => u.topics.length > 0) }))
      .filter((s) => s.subjects.length > 0),
  };
}

export const removeTopic = (r: Roadmap, si: number, ui: number, ti: number): Roadmap =>
  prune({
    ...r,
    stages: r.stages.map((s, i) =>
      i !== si ? s : { ...s, subjects: s.subjects.map((u, j) => (j !== ui ? u : { ...u, topics: u.topics.filter((_, k) => k !== ti) })) },
    ),
  });

export const removeSubject = (r: Roadmap, si: number, ui: number): Roadmap =>
  prune({ ...r, stages: r.stages.map((s, i) => (i !== si ? s : { ...s, subjects: s.subjects.filter((_, j) => j !== ui) })) });

export const removeStage = (r: Roadmap, si: number): Roadmap => ({ ...r, stages: r.stages.filter((_, i) => i !== si) });

/** Move um tópico uma posição (-1 sobe, +1 desce) dentro do assunto; nas pontas não faz nada. */
export function moveTopic(r: Roadmap, si: number, ui: number, ti: number, dir: -1 | 1): Roadmap {
  const to = ti + dir;
  const topics = r.stages[si]?.subjects[ui]?.topics;
  if (!topics || to < 0 || to >= topics.length) return r;
  return {
    ...r,
    stages: r.stages.map((s, i) =>
      i !== si
        ? s
        : {
            ...s,
            subjects: s.subjects.map((u, j) => {
              if (j !== ui) return u;
              const next = [...u.topics];
              [next[ti], next[to]] = [next[to]!, next[ti]!];
              return { ...u, topics: next };
            }),
          },
    ),
  };
}

/** Move uma etapa inteira (a ordem das etapas define a ordem do cronograma). */
export function moveStage(r: Roadmap, si: number, dir: -1 | 1): Roadmap {
  const to = si + dir;
  if (to < 0 || to >= r.stages.length) return r;
  const stages = [...r.stages];
  [stages[si], stages[to]] = [stages[to]!, stages[si]!];
  return { ...r, stages };
}

export function addTopic(r: Roadmap, si: number, ui: number, name = 'Novo tópico'): Roadmap {
  const current = r.stages[si]?.subjects[ui]?.topics.length ?? LIMITS.topicsPerSubject;
  if (current >= LIMITS.topicsPerSubject) return r;
  return {
    ...r,
    stages: r.stages.map((s, i) =>
      i !== si ? s : { ...s, subjects: s.subjects.map((u, j) => (j !== ui ? u : { ...u, topics: [...u.topics, { name, minutes: 60 }] })) }),
  };
}

/** Nomes vazios viram problema antes de enviar: devolve o texto do primeiro erro ou null. */
export function validateRoadmap(r: Roadmap): string | null {
  if (!r.title.trim()) return 'Dê um nome ao roadmap.';
  if (r.stages.length === 0) return 'O roadmap precisa de pelo menos uma etapa.';
  for (const s of r.stages) {
    if (!s.title.trim()) return 'Toda etapa precisa de um nome.';
    for (const u of s.subjects) {
      if (!u.name.trim()) return 'Todo assunto precisa de um nome.';
      for (const t of u.topics) if (!t.name.trim()) return 'Todo tópico precisa de um nome.';
    }
  }
  return null;
}
