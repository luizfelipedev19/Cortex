import {
  examItemToCardMd,
  gradeChoice,
  localDayKey,
  normalizeSearch,
  selectCountOf,
  validateChoiceOptions,
  type AttemptEntry,
  type AttemptResult,
  type AttemptsPage,
  type CreateAttempt,
  type CreateQuestion,
  type Difficulty,
  type QuestionDetail,
  type QuestionPractice,
  type QuestionsPage,
  type QuestionsQuery,
  type QuestionSummary,
  type QuestionType,
  type UpdateQuestion,
} from '@cortex/shared';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { AppError, notFound } from '../../lib/errors.js';
import { deriveQuestionFields } from '../../lib/question-derived.js';
import { resolveTopicIdSets } from '../../lib/topic-scope.js';
import { markdownPreview } from '../../lib/preview.js';
import { insertCardTx } from '../cards/repository.js';
import { studyDayDate } from '../review/service.js';
import { getSettings } from '../settings/service.js';
import { upsertTagIds } from '../tags/repository.js';
import { normalizeTagName } from '../tags/repository.js';
import {
  createQuestionsRepository,
  type DetailRow,
  type OptionRow,
  type SummaryRow,
  type UpdatePlan,
} from './repository.js';

type Repo = ReturnType<typeof createQuestionsRepository>;
type Stats = QuestionSummary['stats'];
type AttemptRow = NonNullable<Awaited<ReturnType<Repo['findAttempt']>>>;

const NO_STATS = { attempts: 0, correct: 0, lastAttemptAt: null } as const;

function toStats(s: { attempts: number; correct: number; lastAttemptAt: Date | null } | undefined): Stats {
  return s
    ? { attempts: s.attempts, correct: s.correct, lastAttemptAt: s.lastAttemptAt?.toISOString() ?? null }
    : { ...NO_STATS };
}

const toSummary = (q: SummaryRow, stats: Stats): QuestionSummary => ({
  id: q.id,
  type: q.type as QuestionType,
  preview: q.preview,
  difficulty: q.difficulty as Difficulty,
  weight: q.weight,
  topicId: q.topicId,
  noteId: q.noteId,
  collectionId: q.collectionId,
  source: q.source,
  year: q.year,
  tags: q.tags.map((t) => t.tag.name).sort(),
  createdAt: q.createdAt.toISOString(),
  updatedAt: q.updatedAt.toISOString(),
  stats,
});

const toDetail = (q: DetailRow, stats: Stats): QuestionDetail => ({
  ...toSummary(q, stats),
  statementMd: q.statementMd,
  explanationMd: q.explanationMd,
  answerMd: q.answerMd,
  version: q.version,
  options: q.options,
});

const parseIds = (raw: string | null): string[] | null => (raw === null ? null : (JSON.parse(raw) as string[]));

const toAttemptEntry = (a: AttemptRow, currentVersion: number): AttemptEntry => ({
  id: a.id,
  answeredAt: a.answeredAt.toISOString(),
  isCorrect: a.isCorrect,
  selectedOptionIds: parseIds(a.selectedOptionIds),
  responseMs: a.responseMs,
  questionVersion: a.questionVersion,
  outdated: a.questionVersion !== currentVersion,
});

type AttemptQuestion = NonNullable<Awaited<ReturnType<Repo['findQuestionForAttempt']>>>;

function correctionOf(q: AttemptQuestion, isCorrect: boolean): AttemptResult['correction'] {
  return {
    isCorrect,
    correctOptionIds: q.options.filter((o) => o.isCorrect).map((o) => o.id),
    explanationMd: q.explanationMd,
    answerMd: q.type === 'essay' ? q.answerMd : null,
  };
}

const invalidOptions = () => new AppError(400, 'invalid_options');

const MAX_CARD_MD = 20_000;

/** Frente e verso do card de erro: enunciado com as alternativas e a resposta com a explicação. */
function errorCardMd(q: AttemptQuestion): { frontMd: string; backMd: string } | null {
  if (q.type === 'essay') {
    const answer = q.answerMd?.trim();
    if (!answer) return null;
    const back = q.explanationMd.trim() ? `${answer}\n\n${q.explanationMd}` : answer;
    return { frontMd: q.statementMd, backMd: back };
  }
  return examItemToCardMd({
    statementMd: q.statementMd,
    options: q.options.map((o) => ({ id: o.id, textMd: o.textMd })),
    correctIds: q.options.filter((o) => o.isCorrect).map((o) => o.id),
    explanationMd: q.explanationMd,
  });
}

export function createQuestionsService(prisma: PrismaClient) {
  const repo = createQuestionsRepository(prisma);

  async function getQuestion(id: string): Promise<QuestionDetail> {
    const q = await repo.findById(id);
    if (!q) throw notFound();
    return toDetail(q, toStats((await repo.stats([id])).get(id)));
  }

  const linkChecker =
    (noteId?: string | null, topicId?: string | null) => async (tx: Prisma.TransactionClient) => {
      if (noteId && !(await repo.noteExists(tx, noteId))) throw new AppError(400, 'invalid_note');
      if (topicId && !(await repo.topicExists(tx, topicId))) throw new AppError(400, 'invalid_topic');
    };

  async function replay(attempt: AttemptRow, questionId: string): Promise<AttemptResult> {
    if (attempt.questionId !== questionId) throw new AppError(409, 'attempt_conflict');
    const q = await repo.findQuestionForAttempt(prisma, questionId);
    if (!q) throw notFound();
    return {
      attempt: toAttemptEntry(attempt, q.version),
      correction: correctionOf(q, attempt.isCorrect),
      errorCardCreated: false,
    };
  }

  return {
    async list(q: QuestionsQuery): Promise<QuestionsPage> {
      const { items, total } = await repo.list(
        {
          noteId: q.noteId,
          topicIdSets: await resolveTopicIdSets(prisma, q),
          tag: q.tag ? normalizeTagName(q.tag) : q.status === 'ai' ? 'gerada-por-ia' : undefined,
          type: q.type,
          difficulty: q.difficulty,
          collectionId: q.collectionId,
          search: q.q ? normalizeSearch(q.q) : undefined,
          status: q.status === 'unanswered' || q.status === 'missed' ? q.status : undefined,
        },
        (q.page - 1) * q.pageSize,
        q.pageSize,
      );
      const stats = await repo.stats(items.map((i) => i.id));
      return {
        items: items.map((i) => toSummary(i, toStats(stats.get(i.id)))),
        page: q.page,
        pageSize: q.pageSize,
        total,
      };
    },

    get: getQuestion,

    async create(input: CreateQuestion): Promise<QuestionDetail> {
      let options: { textMd: string; isCorrect: boolean }[] = [];
      let answerMd: string | null = null;
      if (input.type === 'single' || input.type === 'multiple') {
        options = input.options;
        if (validateChoiceOptions(input.type, options)) throw invalidOptions();
      } else if (input.type === 'true_false') {
        options = [
          { textMd: 'Verdadeiro', isCorrect: input.correctAnswer },
          { textMd: 'Falso', isCorrect: !input.correctAnswer },
        ];
      } else {
        answerMd = input.answerMd;
      }
      const source = input.source ?? null;
      const id = await repo.create(
        {
          type: input.type,
          statementMd: input.statementMd,
          explanationMd: input.explanationMd,
          answerMd,
          ...deriveQuestionFields({
            statementMd: input.statementMd,
            optionsMd: options.map((o) => o.textMd),
            answerMd,
            explanationMd: input.explanationMd,
            source,
          }),
          difficulty: input.difficulty,
          weight: input.weight,
          source,
          year: input.year ?? null,
          topicId: input.topicId ?? null,
          noteId: input.noteId ?? null,
        },
        options,
        input.tags,
        linkChecker(input.noteId, input.topicId),
      );
      return getQuestion(id);
    },

    async update(id: string, input: UpdateQuestion): Promise<QuestionDetail> {
      const updated = await repo.update(id, async (cur, tx): Promise<UpdatePlan> => {
        const type = cur.type as QuestionType;
        if (input.type !== undefined && input.type !== type) throw new AppError(400, 'type_immutable');
        const isChoice = type === 'single' || type === 'multiple';
        if (
          (input.options !== undefined && !isChoice) ||
          (input.correctAnswer !== undefined && type !== 'true_false') ||
          (input.answerMd !== undefined && type !== 'essay')
        ) {
          throw invalidOptions();
        }
        await linkChecker(input.noteId, input.topicId)(tx);

        let bumpVersion = false;
        let options: UpdatePlan['options'];
        let finalTexts = cur.options.map((o) => o.textMd);

        if (isChoice && input.options) {
          if (validateChoiceOptions(type, input.options)) throw invalidOptions();
          const byId = new Map(cur.options.map((o) => [o.id, o]));
          const seen = new Set<string>();
          const update: OptionRow[] = [];
          const create: { position: number; textMd: string; isCorrect: boolean }[] = [];
          input.options.forEach((o, position) => {
            if (o.id === undefined) {
              create.push({ position, textMd: o.textMd, isCorrect: o.isCorrect });
              return;
            }
            const prev = byId.get(o.id);
            if (!prev || seen.has(o.id)) throw new AppError(400, 'invalid_option_id');
            seen.add(o.id);
            if (prev.isCorrect !== o.isCorrect) bumpVersion = true;
            update.push({ id: o.id, position, textMd: o.textMd, isCorrect: o.isCorrect });
          });
          const removeIds = cur.options.filter((o) => !seen.has(o.id)).map((o) => o.id);
          if (removeIds.length > 0 || create.length > 0) bumpVersion = true;
          options = { removeIds, update, create };
          finalTexts = input.options.map((o) => o.textMd);
        } else if (type === 'true_false' && input.correctAnswer !== undefined) {
          const [v, f] = cur.options;
          if (!v || !f) throw invalidOptions();
          if (v.isCorrect !== input.correctAnswer) {
            bumpVersion = true;
            options = {
              removeIds: [],
              update: [
                { ...v, isCorrect: input.correctAnswer },
                { ...f, isCorrect: !input.correctAnswer },
              ],
              create: [],
            };
          }
        }

        const statementMd = input.statementMd ?? cur.statementMd;
        const explanationMd = input.explanationMd ?? cur.explanationMd;
        const answerMd = type === 'essay' ? (input.answerMd ?? cur.answerMd) : null;
        const source = input.source !== undefined ? input.source : cur.source;
        return {
          bumpVersion,
          options,
          tags: input.tags,
          data: {
            statementMd,
            explanationMd,
            answerMd,
            ...deriveQuestionFields({ statementMd, optionsMd: finalTexts, answerMd, explanationMd, source }),
            difficulty: input.difficulty ?? cur.difficulty,
            weight: input.weight ?? cur.weight,
            source,
            year: input.year !== undefined ? input.year : cur.year,
            topicId: input.topicId !== undefined ? input.topicId : cur.topicId,
            noteId: input.noteId !== undefined ? input.noteId : cur.noteId,
          },
        };
      });
      if (!updated) throw notFound();
      return toDetail(updated, toStats((await repo.stats([id])).get(id)));
    },

    async remove(id: string): Promise<void> {
      if (!(await repo.softDelete(id))) throw notFound();
    },

    async practice(id: string): Promise<QuestionPractice> {
      const q = await repo.findForPractice(id);
      if (!q) throw notFound();
      const type = q.type as QuestionType;
      return {
        id: q.id,
        type,
        version: q.version,
        statementMd: q.statementMd,
        options: q.options.map((o) => ({ id: o.id, position: o.position, textMd: o.textMd })),
        selectCount: selectCountOf(type, q.options),
        topicId: q.topicId,
        tags: q.tags.map((t) => t.tag.name).sort(),
      };
    },

    // Retorna `created` para a rota escolher 201 (nova) ou 200 (repetição idempotente).
    async answer(
      questionId: string,
      input: CreateAttempt,
    ): Promise<{ result: AttemptResult; created: boolean }> {
      try {
        const out = await prisma.$transaction(async (tx): Promise<{ replayOf: AttemptRow } | { result: AttemptResult }> => {
          const existing = await repo.findAttempt(tx, input.attemptId);
          if (existing) return { replayOf: existing };

          const q = await repo.findQuestionForAttempt(tx, questionId);
          if (!q) throw notFound();
          if (input.version !== q.version) throw new AppError(409, 'question_changed');

          const selected = input.selectedOptionIds;
          let isCorrect: boolean;
          let selectedJson: string | null = null;
          if (q.type === 'essay') {
            if (selected && selected.length > 0) throw new AppError(400, 'invalid_selection');
            if (input.selfAssessment === undefined) throw new AppError(400, 'self_assessment_required');
            isCorrect = input.selfAssessment;
          } else {
            if (!selected || selected.length === 0) throw new AppError(400, 'empty_selection');
            const active = new Set(q.options.map((o) => o.id));
            if (selected.some((s) => !active.has(s))) throw new AppError(400, 'invalid_selection');
            isCorrect = gradeChoice(
              q.options.filter((o) => o.isCorrect).map((o) => o.id),
              selected,
            );
            selectedJson = JSON.stringify(selected);
          }

          const now = new Date();
          const settings = await getSettings(tx);
          const { timezone } = settings;
          const row = await repo.insertAttempt(tx, {
            id: input.attemptId,
            questionId,
            questionVersion: q.version,
            selectedOptionIds: selectedJson,
            textAnswer: q.type === 'essay' ? (input.textAnswer ?? null) : null,
            isCorrect,
            responseMs: Math.min(input.responseMs, 3_600_000),
            answeredAt: now,
            studyDay: studyDayDate(localDayKey(now, timezone)),
          });

          // Um card por questão: errar de novo não duplica. Card apagado conta como ausente e pode ser recriado.
          let errorCardCreated = false;
          if (!isCorrect && settings.autoCardOnWrong && !(await repo.hasErrorCard(tx, questionId))) {
            const md = errorCardMd(q);
            if (md && md.frontMd.length <= MAX_CARD_MD && md.backMd.length <= MAX_CARD_MD) {
              await insertCardTx(tx, {
                type: 'basic',
                frontMd: md.frontMd,
                backMd: md.backMd,
                preview: markdownPreview(md.frontMd),
                topicId: q.topicId,
                noteId: q.noteId,
                tagIds: await upsertTagIds(tx, ['erro']),
                variants: ['fwd'],
                sourceQuestionId: questionId,
              });
              errorCardCreated = true;
            }
          }
          return {
            result: { attempt: toAttemptEntry(row, q.version), correction: correctionOf(q, isCorrect), errorCardCreated },
          };
        });
        if ('replayOf' in out) return { result: await replay(out.replayOf, questionId), created: false };
        return { result: out.result, created: true };
      } catch (e) {
        // Corrida na PK: outra requisição inseriu o mesmo attemptId; relê e trata como repetição.
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          const existing = await repo.findAttempt(prisma, input.attemptId);
          if (existing) return { result: await replay(existing, questionId), created: false };
          // O id é de outra conta (invisível para este cliente): conflito, sem expor nada.
          throw new AppError(409, 'attempt_conflict');
        }
        throw e;
      }
    },

    async attempts(id: string, page: number, pageSize: number): Promise<AttemptsPage> {
      const q = await repo.findVersion(id);
      if (!q) throw notFound();
      const { items, total } = await repo.attempts(id, (page - 1) * pageSize, pageSize);
      return { items: items.map((a) => toAttemptEntry(a, q.version)), page, pageSize, total };
    },
  };
}
