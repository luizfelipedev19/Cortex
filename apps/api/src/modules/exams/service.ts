import { randomInt, randomUUID } from 'node:crypto';
import {
  distributeByDomain,
  domainBreakdown,
  examClock,
  examItemToCardMd,
  gradeChoice,
  localDayKey,
  pickWeighted,
  scoreExam,
  shuffle,
  type CreateExam,
  type ExamAnswerSaved,
  type ExamCardsBody,
  type ExamCardsResult,
  type ExamClock,
  type ExamFinishReason,
  type ExamMode,
  type ExamPlan,
  type ExamQuestionView,
  type ExamResult,
  type ExamSession,
  type ExamStatus,
  type ExamSummary,
  type ExamWarning,
  type ExamsPage,
  type ExamsQuery,
  type QuestionType,
  type SaveExamAnswer,
} from '@cortex/shared';
import { Prisma, type Exam, type PrismaClient } from '../../generated/prisma/client.js';
import { AppError, notFound } from '../../lib/errors.js';
import { markdownPreview } from '../../lib/preview.js';
import { effectiveDomainMap } from '../../lib/topic-domain.js';
import { insertCardTx } from '../cards/repository.js';
import { studyDayDate } from '../review/service.js';
import { getSettings } from '../settings/service.js';
import { upsertTagIds } from '../tags/repository.js';
import {
  ACTIVE_STATUSES,
  dbErrorToHttp,
  createExamsRepository,
  type Db,
  type NewExamQuestion,
  type PoolRow,
} from './repository.js';

type Tx = Prisma.TransactionClient;
type Track = NonNullable<Awaited<ReturnType<ReturnType<typeof createExamsRepository>['findTrack']>>>;

const EXPIRED = Symbol('expired');
const MAX_CARD_MD = 20_000;

// crypto.randomInt como () => number em [0, 1): 48 bits é o teto do randomInt.
const RANGE = 2 ** 48 - 1;
const secureRng = () => randomInt(0, RANGE) / RANGE;

const parseIds = (raw: string | null): string[] => (raw === null ? [] : (JSON.parse(raw) as string[]));
const isActive = (e: Exam) => ACTIVE_STATUSES.includes(e.status);

const clockInput = (e: Exam) => ({
  status: e.status as ExamStatus,
  elapsedMs: e.elapsedMs,
  resumedAt: e.resumedAt,
  timeLimitS: e.timeLimitS,
});

function clockOf(e: Exam, now: Date): ExamClock {
  const c = examClock(clockInput(e), now);
  return { elapsedMs: c.elapsedMs, remainingMs: c.remainingMs, serverNow: now.toISOString() };
}

const isExpired = (e: Exam, now: Date) => isActive(e) && examClock(clockInput(e), now).expired;

function toSummary(e: Exam, answeredCount: number): ExamSummary {
  return {
    id: e.id,
    trackId: e.trackId,
    mode: e.mode as ExamMode,
    status: e.status as ExamStatus,
    finishReason: (e.finishReason as ExamFinishReason | null) ?? null,
    questionCount: e.questionCount,
    answeredCount,
    timeLimitS: e.timeLimitS,
    startedAt: e.startedAt.toISOString(),
    finishedAt: e.finishedAt?.toISOString() ?? null,
    score:
      e.status === 'finished' && e.scoreScaled !== null && e.scorePct !== null && e.passed !== null
        ? { scaled: e.scoreScaled, pct: e.scorePct, passed: e.passed }
        : null,
  };
}

const conflictOnCreate = () => new AppError(409, 'exam_conflict');

export function createExamsService(prisma: PrismaClient) {
  const repo = createExamsRepository(prisma);

  // Corrige pelo snapshot, grava tentativas dos respondidos e a nota. Única: finish e expiração usam a mesma.
  // Chamar só com o exame travado e ainda ativo.
  async function finalizeExam(tx: Tx, exam: Exam, reason: ExamFinishReason, now: Date): Promise<Exam> {
    const items = await repo.itemsFull(tx, exam.id);
    const graded = items.map((item) => ({
      item,
      isCorrect: gradeChoice(parseIds(item.correctOptionIds), parseIds(item.selectedOptionIds)),
    }));
    await repo.setCorrectness(tx, graded.filter((g) => g.isCorrect).map((g) => g.item.id), true);
    await repo.setCorrectness(tx, graded.filter((g) => !g.isCorrect).map((g) => g.item.id), false);

    const { timezone } = await getSettings(tx);
    await repo.insertAttempts(
      tx,
      graded
        .filter((g) => g.item.answeredAt !== null)
        .map(({ item, isCorrect }) => ({
          id: item.id,
          questionId: item.questionId,
          source: 'exam',
          questionVersion: item.questionVersion,
          selectedOptionIds: item.selectedOptionIds,
          isCorrect,
          responseMs: null,
          answeredAt: item.answeredAt!,
          studyDay: studyDayDate(localDayKey(item.answeredAt!, timezone)),
        })),
    );

    const limitMs = exam.timeLimitS !== null ? exam.timeLimitS * 1000 : null;
    let finishedAt = now;
    let elapsedMs = examClock(clockInput(exam), now).elapsedMs;
    if (limitMs !== null) {
      // time_up: o prazo, não o momento em que alguém tocou no exame.
      if (reason === 'time_up' && exam.resumedAt) {
        finishedAt = new Date(exam.resumedAt.getTime() + (limitMs - exam.elapsedMs));
      }
      elapsedMs = reason === 'time_up' ? limitMs : Math.min(elapsedMs, limitMs);
    }
    const score = scoreExam(
      graded.map((g) => ({ weight: g.item.weight, isCorrect: g.isCorrect })),
      { min: exam.scaleMin, max: exam.scaleMax, pass: exam.passScore },
    );
    return repo.updateExam(tx, exam.id, {
      status: 'finished',
      finishReason: reason,
      finishedAt,
      resumedAt: null,
      elapsedMs,
      earnedWeight: score.earnedWeight,
      scorePct: score.pct,
      scoreScaled: score.scaled,
      passed: score.passed,
    });
  }

  // Trava a linha, relê e, se o prazo passou, finaliza. A decisão é tomada DEPOIS do lock.
  async function settle(tx: Tx, id: string, now: Date): Promise<{ exam: Exam; settled: boolean }> {
    await repo.lockExam(tx, id);
    let exam = await repo.findExam(tx, id);
    if (!exam) throw notFound();
    if (!isExpired(exam, now)) return { exam, settled: false };
    exam = await finalizeExam(tx, exam, 'time_up', now);
    return { exam, settled: true };
  }

  // Toda mutação passa por aqui. Se esta chamada disparou a expiração, a tx confirma a finalização
  // e só depois a requisição recebe 409 (lançar dentro da tx desfaria a finalização).
  async function locked<T>(
    id: string,
    fn: (tx: Tx, exam: Exam, now: Date) => Promise<T>,
    onExpired: 'reject' | 'continue' = 'reject',
  ): Promise<T> {
    let out: T | typeof EXPIRED;
    try {
      out = await repo.transaction(async (tx) => {
        const now = new Date();
        const { exam, settled } = await settle(tx, id, now);
        if (settled && onExpired === 'reject') return EXPIRED;
        return fn(tx, exam, now);
      });
    } catch (e) {
      dbErrorToHttp(e);
    }
    if (out === EXPIRED) throw new AppError(409, 'exam_finished');
    return out;
  }

  // Leitura sem lock; só abre tx de finalização se o relógio indicar expiração.
  async function readSettled<T>(id: string, read: (db: Db, exam: Exam, now: Date) => Promise<T>): Promise<T> {
    const now = new Date();
    const exam = await repo.findExam(prisma, id);
    if (!exam) throw notFound();
    if (isExpired(exam, now)) return locked(id, (tx, e, n) => read(tx, e, n), 'continue');
    return read(prisma, exam, now);
  }

  async function buildSession(db: Db, exam: Exam, now: Date): Promise<ExamSession> {
    const items = await repo.itemsMeta(db, exam.id);
    return {
      id: exam.id,
      trackId: exam.trackId,
      mode: exam.mode as ExamMode,
      status: exam.status as ExamStatus,
      finishReason: (exam.finishReason as ExamFinishReason | null) ?? null,
      timeLimitS: exam.timeLimitS,
      startedAt: exam.startedAt.toISOString(),
      clock: clockOf(exam, now),
      questionCount: exam.questionCount,
      items: items.map((i) => ({
        position: i.position,
        answered: i.answeredAt !== null,
        flagged: i.flagged,
        changed: i.question.version !== i.questionVersion,
        deleted: i.question.deletedAt !== null,
      })),
    };
  }

  async function buildResult(db: Db, exam: Exam): Promise<ExamResult> {
    const items = await repo.itemsForResult(db, exam.id);
    const answered = items.filter((i) => i.answeredAt !== null).length;
    const rows = items.map((i) => ({
      domainId: i.domainId,
      domainName: i.domainName,
      weight: i.weight,
      isCorrect: i.isCorrect === true,
    }));
    return {
      exam: toSummary(exam, answered),
      score: {
        earnedWeight: exam.earnedWeight ?? 0,
        totalWeight: exam.totalWeight,
        pct: exam.scorePct ?? 0,
        scaled: exam.scoreScaled ?? exam.scaleMin,
        passed: exam.passed ?? false,
        scale: { min: exam.scaleMin, max: exam.scaleMax, pass: exam.passScore },
      },
      byDomain: domainBreakdown(rows),
      items: items.map((i) => ({
        position: i.position,
        questionId: i.questionId,
        type: i.question.type as QuestionType,
        preview: i.question.preview ?? '',
        domainName: i.domainName,
        weight: i.weight,
        answered: i.answeredAt !== null,
        isCorrect: i.isCorrect === true,
        flagged: i.flagged,
        cardId: i.cardId,
      })),
    };
  }

  async function buildQuestionView(db: Db, exam: Exam, position: number): Promise<ExamQuestionView> {
    if (exam.status === 'paused') throw new AppError(409, 'exam_paused');
    if (exam.status !== 'in_progress' && exam.status !== 'finished') throw new AppError(409, 'exam_not_active');
    const item = await repo.itemMeta(db, exam.id, position);
    if (!item) throw notFound();
    const [q, live] = await Promise.all([
      repo.liveQuestion(db, item.questionId),
      repo.liveOptions(db, parseIds(item.optionIds)),
    ]);
    if (!q) throw notFound();
    const text = new Map(live.map((o) => [o.id, o.textMd]));
    const correctIds = parseIds(item.correctOptionIds);
    const type = q.type as QuestionType;
    const base = {
      position: item.position,
      questionId: item.questionId,
      type,
      statementMd: q.statementMd,
      options: parseIds(item.optionIds).map((id) => ({ id, textMd: text.get(id) ?? '' })),
      selectCount: type === 'multiple' ? correctIds.length : null,
      selectedOptionIds: parseIds(item.selectedOptionIds),
      flagged: item.flagged,
      changed: item.question.version !== item.questionVersion,
      deleted: item.question.deletedAt !== null,
    };
    if (exam.status !== 'finished') return { ...base, revealed: false };
    return {
      ...base,
      revealed: true,
      correction: {
        isCorrect: item.isCorrect === true,
        correctOptionIds: correctIds,
        explanationMd: q.explanationMd,
      },
    };
  }

  // Seleção de questões (dryRun e criação usam o mesmo caminho).
  async function selectQuestions(db: Db, track: Track, input: CreateExam) {
    const topics = await repo.topicsOfTrack(db, track.id);
    const domainOf = effectiveDomainMap(topics);

    let topicScope: string[] | undefined;
    if (input.mode === 'custom' && input.topicIds && input.topicIds.length > 0) {
      const known = new Set(topics.map((t) => t.id));
      if (input.topicIds.some((id) => !known.has(id))) throw new AppError(400, 'invalid_topic');
      const children = new Map<string, string[]>();
      for (const t of topics) {
        if (t.parentId) children.set(t.parentId, [...(children.get(t.parentId) ?? []), t.id]);
      }
      const seen = new Set(input.topicIds);
      topicScope = [...seen];
      for (let i = 0; i < topicScope.length; i++) {
        for (const c of children.get(topicScope[i]!) ?? []) {
          if (!seen.has(c)) {
            seen.add(c);
            topicScope.push(c);
          }
        }
      }
    }

    const pool = await repo.pool(db, {
      trackId: track.id,
      difficulties: input.difficulties,
      topicScope,
    });
    const n = input.questionCount;
    const rng = secureRng;
    const warnings: ExamWarning[] = [];
    const byId = new Map(pool.map((r) => [r.id, r]));
    const domainName = new Map(track.domains.map((d) => [d.id, d.name]));
    let chosen: PoolRow[];
    let plan: ExamPlan;

    if (input.mode === 'custom') {
      if (pool.length === 0) throw new AppError(400, 'no_questions');
      chosen = pickWeighted(pool, Math.min(n, pool.length), rng).map((id) => byId.get(id)!);
      if (pool.length < n) warnings.push({ code: 'total_shortfall', requested: n, available: pool.length });
      plan = { available: pool.length, requested: n, total: chosen.length, perDomain: [], warnings };
    } else {
      const domains = track.domains.filter((d) => d.weightPercent > 0);
      const sum = domains.reduce((s, d) => s + d.weightPercent, 0);
      if (sum === 0) throw new AppError(400, 'no_domain_weights');
      if (sum !== 100) warnings.push({ code: 'weights_not_100' });

      const groups = new Map<string, PoolRow[]>(domains.map((d) => [d.id, []]));
      let excluded = 0;
      for (const r of pool) {
        const dom = domainOf.get(r.topicId) ?? null;
        if (dom === null) excluded++;
        else groups.get(dom)?.push(r);
      }
      if (excluded > 0) warnings.push({ code: 'excluded_without_domain', count: excluded });

      const available = Object.fromEntries([...groups].map(([id, rows]) => [id, rows.length]));
      const dist = distributeByDomain(
        n,
        domains.map((d) => ({ id: d.id, weight: d.weightPercent })),
        available,
      );
      for (const s of dist.shortfall) warnings.push({ code: 'domain_shortfall', ...s });
      if (dist.total < n) warnings.push({ code: 'total_shortfall', requested: n, available: dist.total });
      if (dist.total === 0) throw new AppError(400, 'no_questions');

      chosen = domains.flatMap((d) => {
        const rows = groups.get(d.id)!;
        const byRow = new Map(rows.map((r) => [r.id, r]));
        return pickWeighted(rows, dist.perDomain[d.id] ?? 0, rng).map((id) => byRow.get(id)!);
      });
      plan = {
        available: Object.values(available).reduce((s, v) => s + v, 0),
        requested: n,
        total: dist.total,
        perDomain: domains.map((d) => ({
          domainId: d.id,
          name: d.name,
          weightPercent: d.weightPercent,
          requested: dist.requested[d.id] ?? 0,
          allocated: dist.perDomain[d.id] ?? 0,
          available: available[d.id] ?? 0,
        })),
        warnings,
      };
    }
    return { plan, chosen, domainOf, domainName, rng };
  }

  async function createInTx(tx: Tx, input: CreateExam, now: Date) {
    if (!(await repo.lockTrack(tx, input.trackId))) throw notFound();

    const existing = await repo.findExam(tx, input.examId);
    if (existing) {
      if (existing.trackId !== input.trackId) throw conflictOnCreate();
      // Replay de um simulado já vencido devolve o estado real (finalizado), não in_progress com 0 restante.
      return replay(tx, (await settle(tx, existing.id, now)).exam, now);
    }

    // Um ativo expirado não bloqueia a criação: é finalizado antes.
    for (const { id } of await repo.activeInTrack(tx, input.trackId)) {
      const { exam } = await settle(tx, id, now);
      if (isActive(exam)) throw new AppError(409, 'exam_in_progress');
    }

    const track = (await repo.findTrack(tx, input.trackId))!;
    const { plan, chosen, domainOf, domainName, rng } = await selectQuestions(tx, track, input);

    const ordered = shuffle(chosen, rng);
    const options = await repo.activeOptionsOf(tx, ordered.map((r) => r.id));
    const byQuestion = new Map<string, { id: string; isCorrect: boolean }[]>();
    for (const o of options) byQuestion.set(o.questionId, [...(byQuestion.get(o.questionId) ?? []), o]);

    const examId = input.examId;
    const rows: NewExamQuestion[] = ordered.map((q, position) => {
      const opts = byQuestion.get(q.id) ?? [];
      const shown = q.type === 'true_false' ? opts : shuffle(opts, rng);
      const domainId = domainOf.get(q.topicId) ?? null;
      return {
        id: randomUUID(),
        examId,
        position,
        questionId: q.id,
        questionVersion: q.version,
        weight: q.weight,
        optionIds: JSON.stringify(shown.map((o) => o.id)),
        correctOptionIds: JSON.stringify(opts.filter((o) => o.isCorrect).map((o) => o.id)),
        domainId,
        domainName: domainId ? (domainName.get(domainId) ?? null) : null,
      };
    });

    const exam = await repo.insertExam(tx, {
      id: examId,
      trackId: input.trackId,
      mode: input.mode,
      configJson: JSON.stringify({
        v: 1,
        mode: input.mode,
        questionCount: input.questionCount,
        topicIds: input.topicIds ?? [],
        difficulties: input.difficulties ?? ['easy', 'medium', 'hard'],
        timeLimitS: input.timeLimitS,
        plan,
      }),
      status: 'in_progress',
      timeLimitS: input.timeLimitS,
      startedAt: now,
      resumedAt: now,
      elapsedMs: 0,
      questionCount: rows.length,
      totalWeight: rows.reduce((s, r) => s + r.weight, 0),
      scaleMin: track.scoreMin,
      scaleMax: track.scoreMax,
      passScore: track.passScore,
    });
    await repo.insertItems(tx, rows);
    return { created: true, exam: await buildSession(tx, exam, now), plan };
  }

  async function replay(db: Db, exam: Exam, now: Date) {
    const plan = (JSON.parse(exam.configJson) as { plan: ExamPlan }).plan;
    return { created: false, exam: await buildSession(db, exam, now), plan };
  }

  return {
    // dryRun devolve só o plano; a criação devolve `created` para a rota escolher 201 ou 200.
    async create(input: CreateExam): Promise<
      { dryRun: true; plan: ExamPlan } | { dryRun: false; created: boolean; exam: ExamSession; plan: ExamPlan }
    > {
      if (input.dryRun) {
        try {
          const track = await repo.findTrack(prisma, input.trackId);
          if (!track) throw notFound();
          return { dryRun: true, plan: (await selectQuestions(prisma, track, input)).plan };
        } catch (e) {
          return dbErrorToHttp(e);
        }
      }
      try {
        const out = await repo.transaction((tx) => createInTx(tx, input, new Date()));
        return { dryRun: false, ...out };
      } catch (e) {
        // Corrida na PK com outra trilha/requisição: relê e trata como repetição idempotente.
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          const existing = await repo.findExam(prisma, input.examId);
          if (!existing || existing.trackId !== input.trackId) throw conflictOnCreate();
          return { dryRun: false, ...(await replay(prisma, existing, new Date())) };
        }
        return dbErrorToHttp(e);
      }
    },

    async list(q: ExamsQuery): Promise<ExamsPage> {
      const where: Prisma.ExamWhereInput = {
        trackId: q.trackId,
        status:
          q.status === 'active' ? { in: ACTIVE_STATUSES } : q.status === 'finished' ? 'finished' : q.status,
      };
      const { items, total } = await repo.list(where, (q.page - 1) * q.pageSize, q.pageSize);
      const now = new Date();
      let page = items;
      const stale = items.filter((e) => isExpired(e, now)).map((e) => e.id);
      if (stale.length > 0) {
        for (const id of stale) await locked(id, async () => undefined, 'continue');
        const fresh = new Map((await repo.findExamsByIds(prisma, stale)).map((e) => [e.id, e]));
        page = items.map((e) => fresh.get(e.id) ?? e);
      }
      const counts = await repo.answeredCounts(prisma, page.map((e) => e.id));
      return {
        items: page.map((e) => toSummary(e, counts.get(e.id) ?? 0)),
        page: q.page,
        pageSize: q.pageSize,
        total,
      };
    },

    get: (id: string): Promise<ExamSession> => readSettled(id, (db, exam, now) => buildSession(db, exam, now)),

    question: (id: string, position: number): Promise<ExamQuestionView> =>
      readSettled(id, (db, exam) => buildQuestionView(db, exam, position)),

    result: (id: string): Promise<ExamResult> =>
      readSettled(id, async (db, exam) => {
        if (exam.status !== 'finished') throw new AppError(409, 'exam_not_finished');
        return buildResult(db, exam);
      }),

    save: (id: string, position: number, input: SaveExamAnswer): Promise<ExamAnswerSaved> =>
      locked(id, async (tx, exam, now) => {
        if (exam.status === 'finished') throw new AppError(409, 'exam_finished');
        if (exam.status === 'paused') throw new AppError(409, 'exam_paused');
        if (exam.status !== 'in_progress') throw new AppError(409, 'exam_not_active');
        const item = await repo.itemMeta(tx, id, position);
        if (!item) throw notFound();
        const shown = new Set(parseIds(item.optionIds));
        const sel = input.selectedOptionIds;
        const q = await repo.liveQuestion(tx, item.questionId);
        const max = q?.type === 'multiple' ? parseIds(item.correctOptionIds).length : 1;
        if (sel.some((s) => !shown.has(s)) || sel.length > max) throw new AppError(400, 'invalid_selection');
        await repo.saveAnswer(tx, id, position, {
          selectedOptionIds: sel.length > 0 ? JSON.stringify(sel) : null,
          flagged: input.flagged,
          answeredAt: sel.length > 0 ? now : null,
        });
        return {
          position,
          answered: sel.length > 0,
          flagged: input.flagged,
          clock: clockOf(exam, now),
        };
      }),

    pause: (id: string): Promise<ExamSession> =>
      locked(id, async (tx, exam, now) => {
        if (exam.status === 'finished') throw new AppError(409, 'exam_finished');
        if (exam.status === 'abandoned') throw new AppError(409, 'exam_not_active');
        if (exam.status === 'paused') return buildSession(tx, exam, now);
        const paused = await repo.updateExam(tx, id, {
          status: 'paused',
          elapsedMs: examClock(clockInput(exam), now).elapsedMs,
          resumedAt: null,
        });
        return buildSession(tx, paused, now);
      }),

    resume: (id: string): Promise<ExamSession> =>
      locked(id, async (tx, exam, now) => {
        if (exam.status === 'finished') throw new AppError(409, 'exam_finished');
        if (exam.status === 'abandoned') throw new AppError(409, 'exam_not_active');
        if (exam.status === 'in_progress') return buildSession(tx, exam, now);
        const resumed = await repo.updateExam(tx, id, { status: 'in_progress', resumedAt: now });
        return buildSession(tx, resumed, now);
      }),

    // Após o prazo o exame já foi finalizado (time_up) por `locked`; o envio devolve o resultado gravado.
    finish: (id: string): Promise<ExamResult> =>
      locked(
        id,
        async (tx, exam, now) => {
          if (exam.status === 'abandoned') throw new AppError(409, 'exam_not_active');
          const done = exam.status === 'finished' ? exam : await finalizeExam(tx, exam, 'submitted', now);
          return buildResult(tx, done);
        },
        'continue',
      ),

    // Só itens errados (isCorrect=false) viram card; posição inexistente ou de item correto → invalid_position.
    // O lock do exame serializa chamadas paralelas: cada card é criado uma única vez.
    createCards: (id: string, input: ExamCardsBody): Promise<ExamCardsResult> =>
      locked(
        id,
        async (tx, exam) => {
          if (exam.status !== 'finished') throw new AppError(409, 'exam_not_finished');
          const items = await repo.itemsFull(tx, id);
          const wrong = items.filter((i) => i.isCorrect === false);
          let targets = wrong;
          if (input.positions) {
            const byPos = new Map(wrong.map((i) => [i.position, i]));
            const wanted = [...new Set(input.positions)].sort((a, b) => a - b);
            if (wanted.some((p) => !byPos.has(p))) throw new AppError(400, 'invalid_position');
            targets = wanted.map((p) => byPos.get(p)!);
          }

          const skipped: ExamCardsResult['skipped'] = [];
          const pending = targets.filter((item) => {
            if (item.cardId === null) return true;
            skipped.push({ position: item.position, reason: 'already_created' });
            return false;
          });

          // Questões e opções em lote: evita ~8 consultas por item dentro da transação.
          const questions = new Map(
            (await repo.liveQuestions(tx, [...new Set(pending.map((i) => i.questionId))])).map((q) => [q.id, q]),
          );
          const optionText = new Map(
            (await repo.liveOptionsBatch(tx, pending.flatMap((i) => parseIds(i.optionIds)))).map((o) => [o.id, o.textMd]),
          );

          const drafts: { item: (typeof pending)[number]; frontMd: string; backMd: string; topicId: string | null }[] = [];
          for (const item of pending) {
            const q = questions.get(item.questionId);
            if (!q) throw notFound();
            const { frontMd, backMd } = examItemToCardMd({
              statementMd: q.statementMd,
              options: parseIds(item.optionIds).map((oid) => ({ id: oid, textMd: optionText.get(oid) ?? '' })),
              correctIds: parseIds(item.correctOptionIds),
              explanationMd: q.explanationMd,
            });
            if (frontMd.length > MAX_CARD_MD || backMd.length > MAX_CARD_MD) {
              skipped.push({ position: item.position, reason: 'too_long' });
              continue;
            }
            drafts.push({ item, frontMd, backMd, topicId: q.topicId });
          }

          const cardIds: string[] = [];
          if (drafts.length > 0) {
            const tagIds = await upsertTagIds(tx, ['simulado']);
            for (const { item, frontMd, backMd, topicId } of drafts) {
              const cardId = await insertCardTx(tx, {
                type: 'basic',
                frontMd,
                backMd,
                preview: markdownPreview(frontMd),
                topicId,
                noteId: null,
                tagIds,
                variants: ['fwd'],
              });
              await repo.setCardId(tx, item.id, cardId);
              cardIds.push(cardId);
            }
          }
          return { created: cardIds.length, skipped, cardIds };
        },
        'continue',
      ),

    abandon: (id: string): Promise<void> =>
      locked(id, async (tx, exam, now) => {
        if (exam.status === 'finished') throw new AppError(409, 'exam_finished');
        if (exam.status === 'abandoned') return;
        await repo.updateExam(tx, id, {
          status: 'abandoned',
          elapsedMs: examClock(clockInput(exam), now).elapsedMs,
          resumedAt: null,
        });
      }),
  };
}
