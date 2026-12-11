import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowDown, ArrowUp, Compass, Plus, Sparkles, Trash2 } from 'lucide-react';
import { LIMITS, addTopic, moveStage, moveTopic, removeStage, removeSubject, removeTopic, renameStage, renameSubject, renameTopic, setTopicMinutes, validateRoadmap } from '../lib/roadmapEdit';
import { ROADMAP_LEVEL_LABEL, holidaySet, scheduleRoadmap } from '@cortex/shared';
import type { ApplyRoadmapResponse, GenerateRoadmap, Roadmap } from '@cortex/shared';
import { applyRoadmap, generateRoadmap, getAiSettings } from '../api/ai';
import { AiLock } from '../components/AiLock';
import { Mascot } from '../components/Mascot';
import { Thinking } from '../components/Thinking';
import { summarizeBudget } from '../lib/roadmapBudget';
import { Loading } from '../components/Loading';
import { useLoad } from '../hooks/useLoad';
import { aiErrorText } from '../lib/aiErrors';
import { dayKey, dayLabel, formatMinutes } from '../lib/calendar';

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const LEVELS = Object.keys(ROADMAP_LEVEL_LABEL) as (keyof typeof ROADMAP_LEVEL_LABEL)[];

/** Roadmap com IA: a pessoa diz o que quer estudar e o contexto; a IA monta as etapas e o Cortexo distribui nos dias. */
/** Como o cronograma será montado: o que a IA entendeu do seu texto, editável. A prévia abaixo se atualiza na hora. */
function PrefsPanel({ roadmap, onChange }: { roadmap: Roadmap; onChange: (r: Roadmap) => void }) {
  const prefs = roadmap.prefs ?? {};
  const themes = [...new Set(roadmap.stages.map((s) => s.theme).filter((x): x is string => Boolean(x)))];
  const set = (p: Partial<NonNullable<Roadmap['prefs']>>) => onChange({ ...roadmap, prefs: { ...prefs, ...p } });
  const num = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.floor(Number(v)) || 0) || null);
  return (
    <div className="stack" role="group" aria-label="Preferências do cronograma">
      <p className="muted">É o que o Cortexo entendeu do seu texto. Ajuste se preferir; a prévia abaixo muda na hora.</p>
      <div className="mw-fields">
        <div>
          <label htmlFor="pf-lane">Bloco diário em paralelo</label>
          <select
            id="pf-lane"
            value={prefs.lane?.theme ?? ''}
            disabled={themes.length < 2}
            onChange={(e) => set({ lane: e.target.value ? { theme: e.target.value, minutesPerDay: prefs.lane?.minutesPerDay ?? 20 } : null })}
          >
            <option value="">Nenhum (um tema depois do outro)</option>
            {themes.map((th) => (
              <option key={th} value={th}>
                {th}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="pf-lane-min">Minutos por dia desse bloco</label>
          <input
            id="pf-lane-min"
            type="number"
            min={10}
            max={180}
            step={5}
            disabled={!prefs.lane}
            value={prefs.lane?.minutesPerDay ?? 20}
            onChange={(e) => prefs.lane && set({ lane: { ...prefs.lane, minutesPerDay: Math.min(180, Math.max(10, Number(e.target.value) || 20)) } })}
          />
        </div>
        <div>
          <label htmlFor="pf-max">Máximo de temas por semana</label>
          <input id="pf-max" type="number" min={1} max={8} placeholder="sem limite" value={prefs.maxThemesPerWeek ?? ''} onChange={(e) => set({ maxThemesPerWeek: num(e.target.value) })} />
        </div>
        <div>
          <label htmlFor="pf-rev">Semana de revisão a cada (semanas)</label>
          <input id="pf-rev" type="number" min={2} max={12} placeholder="nenhuma" value={prefs.reviewEveryWeeks ?? ''} onChange={(e) => set({ reviewEveryWeeks: num(e.target.value) })} />
        </div>
      </div>
      <label className="check">
        <input type="checkbox" checked={Boolean(prefs.weeklyDeliverable)} onChange={(e) => set({ weeklyDeliverable: e.target.checked })} />
        Entregável prático no último dia de estudo de cada semana
      </label>
    </div>
  );
}

export function RoadmapPage() {
  const ai = useLoad((s) => getAiSettings(s), []);
  const [subjects, setSubjects] = useState('');
  const [context, setContext] = useState('');
  const [level, setLevel] = useState<GenerateRoadmap['level']>('beginner');
  const [weeks, setWeeks] = useState(8);
  const [minutes, setMinutes] = useState(60);
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [examDate, setExamDate] = useState('');
  const [skipHolidays, setSkipHolidays] = useState(true);
  const [roadmap, setRoadmap] = useState<Roadmap | null>(null);
  const [created, setCreated] = useState<ApplyRoadmapResponse | null>(null);
  const [themeFilter, setThemeFilter] = useState('');
  const [busy, setBusy] = useState<'gen' | 'apply' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const edit = (next: Roadmap) => {
    setRoadmap(next);
    setError(null);
  };

  const budget = summarizeBudget({ subjects, level, weeks, weekdays: days.length, minutes });

  const schedule = useMemo(
    () =>
      roadmap
        ? scheduleRoadmap({ stages: roadmap.stages, startDate: dayKey(new Date()), dailyMinutes: minutes, weekdays: days, endBy: examDate || null, prefs: roadmap.prefs, ...(skipHolidays ? { skipDates: holidaySet(dayKey(new Date())) } : {}) })
        : null,
    [roadmap, minutes, days, examDate, skipHolidays],
  );

  // Resumo por tema, filtro e aviso de prazo estourado.
  const themeStats = useMemo(() => {
    const m = new Map<string, number>();
    for (const st of roadmap?.stages ?? []) {
      const min = st.subjects.reduce((n, su) => n + su.topics.reduce((k, tp) => k + tp.minutes, 0), 0);
      const key = st.theme ?? 'Geral';
      m.set(key, (m.get(key) ?? 0) + min);
    }
    return [...m].map(([theme, minutes]) => ({ theme, minutes }));
  }, [roadmap]);
  const firstShown = roadmap ? roadmap.stages.findIndex((s) => !themeFilter || (s.theme ?? 'Geral') === themeFilter) : -1;
  const overrun = Boolean(schedule?.endDate) && schedule!.endDate! > dayKey(new Date(Date.now() + weeks * 7 * 86_400_000));

  if (ai.loading && !ai.data) return <Loading />;

  async function generate() {
    setBusy('gen');
    setError(null);
    setRoadmap(null);
    setCreated(null);
    setThemeFilter('');
    try {
      setRoadmap(await generateRoadmap({ subjects, level, weeks, dailyMinutes: minutes, weekdays: days, ...(context.trim() ? { context: context.trim() } : {}) }));
    } catch (err) {
      setError(aiErrorText(err));
    } finally {
      setBusy(null);
    }
  }

  async function apply() {
    if (!roadmap) return;
    const problem = validateRoadmap(roadmap);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy('apply');
    setError(null);
    try {
      setCreated(await applyRoadmap({ roadmap, dailyMinutes: minutes, weekdays: days, skipHolidays, ...(examDate ? { examDate } : {}) }));
    } catch (err) {
      setError(aiErrorText(err));
    } finally {
      setBusy(null);
    }
  }

  if (created && roadmap) {
    // Assuntos agrupados pelo tema da etapa a que pertencem (o servidor devolve só o título da etapa).
    const themeOfStage = new Map(roadmap.stages.map((st) => [st.title, st.theme ?? 'Geral']));
    const groups = new Map<string, typeof created.subjects>();
    for (const s of created.subjects) {
      const th = themeOfStage.get(s.stage) ?? 'Geral';
      groups.set(th, [...(groups.get(th) ?? []), s]);
    }
    const mins = roadmap.stages.reduce((n, st) => n + st.subjects.reduce((m, su) => m + su.topics.reduce((k, tp) => k + tp.minutes, 0), 0), 0);
    return (
      <div className="page page-wide stack">
        <header className="mw-head">
          <Mascot size={84} mood="cheer" />
          <div>
            <h1>
              <Compass size={26} strokeWidth={1.75} aria-hidden="true" /> Roadmap criado
            </h1>
            <p className="muted">A trilha, os temas e o cronograma já estão no ar.</p>
          </div>
        </header>

        <section className="panel stack" aria-label="Resumo">
          <h2 className="rm-created-title">{roadmap.title}</h2>
          <dl className="rm-stats" role="status">
            <div>
              <dt>Tarefas no cronograma</dt>
              <dd>{created.planItems}</dd>
            </div>
            <div>
              <dt>Carga de conteúdo</dt>
              <dd>{formatMinutes(mins)}</dd>
            </div>
            <div>
              <dt>Termina em</dt>
              <dd>{created.endDate ? dayLabel(created.endDate) : '—'}</dd>
            </div>
            <div>
              <dt>Temas</dt>
              <dd>{groups.size}</dd>
            </div>
          </dl>
          {created.truncated && (
            <p className="field-warn" role="alert">
              Parte do conteúdo não coube antes da data da prova.
            </p>
          )}
          <div className="actions">
            <Link to="/plan" className="button primary">
              Ver cronograma
            </Link>
            <Link to="/tracks" className="button">
              Ver trilha
            </Link>
            <Link to="/exams/ai" className="button">
              Simulado com IA
            </Link>
          </div>
        </section>

        <section className="stack" aria-labelledby="prova-title">
          <h2 id="prova-title">Gerar questões por assunto</h2>
          <p className="muted">A IA cria questões do assunto; você revisa e treina. Boa hora para fazer isso ao terminar cada etapa.</p>
          {[...groups].map(([theme, subs], gi) => (
            <details key={theme} className="panel rm-theme" open={gi === 0}>
              <summary>
                <strong>{theme}</strong> <span className="muted">· {subs.length} {subs.length === 1 ? 'assunto' : 'assuntos'}</span>
              </summary>
              <ul className="rm-subjects">
                {subs.map((s) => (
                  <li key={s.topicId}>
                    <Link to={`/exercises?trackId=${created.trackId}&topicId=${s.topicId}&tema=${encodeURIComponent(s.name)}`} title={s.stage}>
                      <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />
                      <span>{s.name}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </section>
      </div>
    );
  }

  return (
    <div className="page page-wide stack mw">
      <header className="mw-head">
        <Mascot size={84} mood="think" />
        <div>
          <h1>
            <Compass size={26} strokeWidth={1.75} aria-hidden="true" /> Roadmap com IA
          </h1>
          <p className="muted">Diga o que quer estudar e para quê. A IA monta as etapas em ordem, o Cortexo distribui nos dias e cria a trilha e o cronograma.</p>
        </div>
      </header>

      {!ai.data?.configured && (
        <AiLock title="Roadmap com IA">
          <p className="muted">
            Prefere sem IA? Monte sua trilha e o cronograma à mão em <Link to="/tracks">Trilhas de estudo</Link> e <Link to="/plan">Cronograma diário</Link>.
          </p>
        </AiLock>
      )}

      <form
        className="mw-grid"
        hidden={!ai.data?.configured}
        onSubmit={(e) => {
          e.preventDefault();
          void generate();
        }}
      >
        <div className="mw-steps">
          <section className="mw-step" aria-labelledby="rm-s1">
            <span className="mw-num" aria-hidden="true">
              1
            </span>
            <div className="stack">
              <h2 id="rm-s1">O que você quer estudar?</h2>
              <textarea
                id="rm-subjects"
                aria-labelledby="rm-s1"
                required
                rows={5}
                maxLength={3000}
                placeholder={'Um tema por linha, por exemplo:\nArquitetura de sistemas\nLinux\nBack-end com PHP\nInglês'}
                value={subjects}
                onChange={(e) => setSubjects(e.target.value)}
              />
              <small className={subjects.length > 2700 ? 'field-warn' : 'muted'}>
                {subjects.length}/3000 caracteres. Com 2 a 8 linhas, cada tema é montado em separado, o que deixa o roadmap mais completo.
              </small>
            </div>
          </section>

          <section className="mw-step" aria-labelledby="rm-s2">
            <span className="mw-num" aria-hidden="true">
              2
            </span>
            <div className="stack">
              <h2 id="rm-s2">Qual é o seu objetivo? (opcional)</h2>
              <textarea
                id="rm-context"
                aria-labelledby="rm-s2"
                rows={4}
                maxLength={6000}
                placeholder="Ex.: quero uma vaga de back-end júnior em 6 meses; já sei lógica de programação; inglês só leitura. Pode dizer o que prefere (ex.: no máximo 2 temas por semana)."
                value={context}
                onChange={(e) => setContext(e.target.value)}
              />
              <small className={context.length > 5400 ? 'field-warn' : 'muted'}>{context.length}/6000 caracteres</small>
            </div>
          </section>

          <section className="mw-step" aria-labelledby="rm-s3">
            <span className="mw-num" aria-hidden="true">
              3
            </span>
            <div className="stack">
              <h2 id="rm-s3">Qual é o seu nível?</h2>
              <div className="opts" role="radiogroup" aria-labelledby="rm-s3">
                {LEVELS.map((l) => (
                  <label key={l} className="opt">
                    <input type="radio" name="rm-level" className="sr-only" checked={level === l} onChange={() => setLevel(l)} />
                    <span>{ROADMAP_LEVEL_LABEL[l]}</span>
                  </label>
                ))}
              </div>
            </div>
          </section>

          <section className="mw-step" aria-labelledby="rm-s4">
            <span className="mw-num" aria-hidden="true">
              4
            </span>
            <div className="stack">
              <h2 id="rm-s4">Quanto tempo você tem?</h2>
              <div className="mw-fields">
                <div>
                  <label htmlFor="rm-weeks">Duração (semanas)</label>
                  <input id="rm-weeks" type="number" min={2} max={26} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} />
                </div>
                <div>
                  <label htmlFor="rm-min">Minutos por dia</label>
                  <input id="rm-min" type="number" min={15} max={720} step={15} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
                </div>
                <div>
                  <label htmlFor="rm-exam">Data limite (opcional)</label>
                  <input id="rm-exam" type="date" min={dayKey(new Date())} value={examDate} onChange={(e) => setExamDate(e.target.value)} />
                </div>
              </div>
              <div className="opts" role="group" aria-label="Dias de estudo">
                {WEEKDAYS.map((w, i) => (
                  <label key={w} className="opt">
                    <input type="checkbox" className="sr-only" checked={days.includes(i)} onChange={(e) => setDays((p) => (e.target.checked ? [...p, i] : p.filter((d) => d !== i)))} />
                    <span>{w}</span>
                  </label>
                ))}
              </div>
              <div className="actions">
                <button type="button" className="sm" onClick={() => setDays([1, 2, 3, 4, 5])}>
                  Segunda a sexta
                </button>
                <button type="button" className="sm" onClick={() => setDays([0, 1, 2, 3, 4, 5, 6])}>
                  Todos os dias
                </button>
                <label className="opt">
                  <input type="checkbox" className="sr-only" checked={skipHolidays} onChange={(e) => setSkipHolidays(e.target.checked)} />
                  <span>Pular feriados nacionais</span>
                </label>
              </div>
            </div>
          </section>
        </div>

        <aside className="mw-side panel stack" aria-labelledby="rm-sum">
          <h2 id="rm-sum">Resumo</h2>
          <ul className="routine">
            <li>
              <span>{budget.hours} h</span>
              de estudo no total
            </li>
            <li>
              <span>{weeks} sem.</span>
              {days.length} {days.length === 1 ? 'dia' : 'dias'} por semana, {formatMinutes(minutes)} por dia
            </li>
            <li>
              <span>{budget.themes}</span>
              {budget.themes === 1 ? 'chamada de IA' : 'chamadas de IA (uma por tema)'}
            </li>
          </ul>
          {budget.warning && (
            <p className="field-warn" role="note">
              {budget.warning}
            </p>
          )}
          <hr />
          <p className="muted">Se o seu texto pedir bloco diário de um tema, limite de temas por semana, revisão periódica ou entregável semanal, o Cortexo entende e mostra aqui antes de criar. Você pode renomear, reordenar, remover e acrescentar tópicos.</p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="primary lg"
            disabled={busy !== null || !ai.data?.configured || subjects.trim().length < 2 || days.length === 0 || minutes < 15}
          >
            <Sparkles size={18} strokeWidth={1.75} aria-hidden="true" /> {busy === 'gen' ? 'Montando… (pode levar até um minuto)' : 'Gerar roadmap'}
          </button>
        </aside>
      </form>

      {busy === 'gen' && <Thinking text="Montando o seu roadmap…" />}
      {roadmap && schedule && (
        <section className="stack rm-result" aria-labelledby="rm-result">
          <header className="panel stack rm-sum">
            <h2 id="rm-result">{roadmap.title}</h2>
            <dl className="rm-stats" role="status">
              <div>
                <dt>Tarefas</dt>
                <dd>{schedule.items.length}</dd>
              </div>
              <div>
                <dt>Dias de estudo</dt>
                <dd>{schedule.studyDays}</dd>
              </div>
              <div>
                <dt>Carga total</dt>
                <dd>{formatMinutes(schedule.totalMinutes)}</dd>
              </div>
              <div data-warn={overrun}>
                <dt>Termina em</dt>
                <dd>{schedule.endDate ? dayLabel(schedule.endDate) : '—'}</dd>
              </div>
            </dl>
            {overrun && (
              <p className="field-warn" role="alert">
                Passa do prazo de {weeks} semanas. Para caber, aumente os minutos por dia ou as semanas, ou remova tópicos e temas abaixo.
              </p>
            )}
            {schedule.truncated && (
              <p className="field-warn" role="alert">
                Nem tudo cabe antes da data limite: aumente os minutos por dia ou a data.
              </p>
            )}
            {roadmap.notes && roadmap.notes.length > 0 && (
              <details className="rm-notes" open={roadmap.notes.length <= 2}>
                <summary>Avisos ({roadmap.notes.length})</summary>
                <ul>
                  {roadmap.notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </details>
            )}
          </header>

          <details className="panel rm-prefs">
            <summary>Como o cronograma será montado</summary>
            <PrefsPanel roadmap={roadmap} onChange={edit} />
          </details>

          {themeStats.length > 1 && (
            <div className="opts" role="group" aria-label="Filtrar por tema">
              <button type="button" className="opt-btn" aria-pressed={themeFilter === ''} onClick={() => setThemeFilter('')}>
                Todos ({roadmap.stages.length} etapas)
              </button>
              {themeStats.map((s) => (
                <button key={s.theme} type="button" className="opt-btn" aria-pressed={themeFilter === s.theme} onClick={() => setThemeFilter(s.theme)}>
                  {s.theme} · {formatMinutes(s.minutes)}
                </button>
              ))}
            </div>
          )}

          <ol className="rm-stages">
            {roadmap.stages.map((st, i) => {
              if (themeFilter && (st.theme ?? 'Geral') !== themeFilter) return null;
              const stMin = st.subjects.reduce((n, su) => n + su.topics.reduce((m, tp) => m + tp.minutes, 0), 0);
              const stCount = st.subjects.reduce((n, su) => n + su.topics.length, 0);
              return (
                <li key={i}>
                  <details className="rm-stage" open={i === firstShown}>
                    <summary>
                      <span className="roadmap-num">{i + 1}</span>
                      <span className="rm-stage-title" title={st.title}>
                        {st.title}
                      </span>
                      {st.theme && <span className="pill">{st.theme}</span>}
                      <span className="muted rm-stage-meta">
                        {stCount} {stCount === 1 ? 'tópico' : 'tópicos'} · {formatMinutes(stMin)}
                      </span>
                    </summary>
                    <div className="rm-stage-body stack">
                      <div className="rm-row">
                        <input aria-label={`Nome da etapa ${i + 1}`} className="rm-title" maxLength={120} value={st.title} onChange={(e) => edit(renameStage(roadmap, i, e.target.value))} />
                        <button type="button" className="icon-btn" aria-label="Subir etapa" disabled={i === 0} onClick={() => edit(moveStage(roadmap, i, -1))}>
                          <ArrowUp size={16} aria-hidden="true" />
                        </button>
                        <button type="button" className="icon-btn" aria-label="Descer etapa" disabled={i === roadmap.stages.length - 1} onClick={() => edit(moveStage(roadmap, i, 1))}>
                          <ArrowDown size={16} aria-hidden="true" />
                        </button>
                        <button type="button" className="icon-btn danger" aria-label={`Remover etapa ${st.title}`} onClick={() => edit(removeStage(roadmap, i))}>
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </div>
                      {st.summary && <p className="muted">{st.summary}</p>}
                      {st.subjects.map((su, j) => (
                        <div key={j} className="stack rm-subject-block">
                          <div className="rm-row">
                            <input aria-label={`Nome do assunto ${su.name}`} className="rm-subject" maxLength={120} value={su.name} onChange={(e) => edit(renameSubject(roadmap, i, j, e.target.value))} />
                            <button type="button" className="icon-btn danger" aria-label={`Remover assunto ${su.name}`} onClick={() => edit(removeSubject(roadmap, i, j))}>
                              <Trash2 size={16} aria-hidden="true" />
                            </button>
                          </div>
                          <ul className="rm-trows">
                            {su.topics.map((tp, k) => (
                              <li key={k} className="rm-trow">
                                <div className="rm-trow-main">
                                  <input aria-label={`Tópico ${k + 1} de ${su.name}`} className="rm-topic" maxLength={160} value={tp.name} onChange={(e) => edit(renameTopic(roadmap, i, j, k, e.target.value))} />
                                  <input
                                    aria-label={`Minutos do tópico ${tp.name}`}
                                    className="rm-min"
                                    type="number"
                                    min={15}
                                    max={600}
                                    step={15}
                                    value={tp.minutes}
                                    onChange={(e) => edit(setTopicMinutes(roadmap, i, j, k, Number(e.target.value)))}
                                  />
                                  <span className="muted">min</span>
                                  <button type="button" className="icon-btn" aria-label="Subir tópico" disabled={k === 0} onClick={() => edit(moveTopic(roadmap, i, j, k, -1))}>
                                    <ArrowUp size={14} aria-hidden="true" />
                                  </button>
                                  <button type="button" className="icon-btn" aria-label="Descer tópico" disabled={k === su.topics.length - 1} onClick={() => edit(moveTopic(roadmap, i, j, k, 1))}>
                                    <ArrowDown size={14} aria-hidden="true" />
                                  </button>
                                  <button type="button" className="icon-btn danger" aria-label={`Remover tópico ${tp.name}`} onClick={() => edit(removeTopic(roadmap, i, j, k))}>
                                    <Trash2 size={14} aria-hidden="true" />
                                  </button>
                                </div>
                                {tp.goal && <small className="muted rm-goal">{tp.goal}</small>}
                              </li>
                            ))}
                          </ul>
                          <div>
                            <button type="button" className="sm" disabled={su.topics.length >= LIMITS.topicsPerSubject} onClick={() => edit(addTopic(roadmap, i, j))}>
                              <Plus size={14} aria-hidden="true" /> Adicionar tópico
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </details>
                </li>
              );
            })}
          </ol>

          <div className="rm-bar">
            <button type="button" className="primary lg" disabled={busy !== null || schedule.items.length === 0} onClick={() => void apply()}>
              {busy === 'apply' ? 'Criando…' : 'Criar trilha e cronograma'}
            </button>
            <button type="button" disabled={busy !== null} onClick={() => void generate()}>
              Gerar outro
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
