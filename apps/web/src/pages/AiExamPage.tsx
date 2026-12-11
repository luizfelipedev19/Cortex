import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Bot, Plus, TriangleAlert, Trash2 } from 'lucide-react';
import { AI_EXAM_MAX_QUESTIONS, AI_EXAM_MAX_SECTIONS } from '@cortex/shared';
import type { CreateQuestion, ExamBlueprint, ExamBlueprintSection } from '@cortex/shared';
import { generateExamPlan, generateQuestions, getAiSettings } from '../api/ai';
import { createExam } from '../api/exams';
import { bulkQuestions, createCollection, listCollections } from '../api/questionCollections';
import { createQuestion } from '../api/questions';
import { createTopic } from '../api/topics';
import { createTrack, updateTrack } from '../api/tracks';
import { AiLock } from '../components/AiLock';
import { Loading } from '../components/Loading';
import { Mascot } from '../components/Mascot';
import { Thinking } from '../components/Thinking';
import { useLoad } from '../hooks/useLoad';
import { aiErrorText } from '../lib/aiErrors';
import { RECOMMENDED_FOR_EXAMS, modelAdvice } from '../lib/aiModels';
import { estimateExamCost, formatTokens, formatUsd, QUESTIONS_PER_CALL } from '../lib/examCost';
import type { Prices } from '../lib/examCost';
import { EXAM_PROMPT_EXAMPLES, EXAM_PROMPT_TIPS } from '../lib/examPrompts';

type Phase = 'prompt' | 'plan' | 'generating' | 'review' | 'saving';
type Draft = CreateQuestion & { _on: boolean; _s: number };

const DIFF_LABEL = { easy: 'Fácil', medium: 'Média', hard: 'Difícil', mixed: 'Variada' } as const;
const KIND_LABEL = { single: 'Múltipla escolha', true_false: 'Certo ou errado', mixed: 'Os dois' } as const;
const KIND_TYPES = { single: ['single'], true_false: ['true_false'], mixed: ['single', 'true_false'] } as const;
const PRICES_KEY = 'cortexo:ai-prices';

function readPrices(): Prices {
  try {
    const raw = JSON.parse(localStorage.getItem(PRICES_KEY) ?? 'null') as Partial<Prices> | null;
    return { inPerM: typeof raw?.inPerM === 'number' ? raw.inPerM : null, outPerM: typeof raw?.outPerM === 'number' ? raw.outPerM : null };
  } catch {
    return { inPerM: null, outPerM: null };
  }
}

const toNum = (s: string): number | null => {
  const n = Number(s.replace(',', '.'));
  return s.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null;
};

/** Simulado com IA: o pedido é livre; a IA propõe o plano, você aprova, vê o custo, revisa as questões e só então o simulado é criado. */
export function AiExamPage() {
  const navigate = useNavigate();
  const ai = useLoad((s) => getAiSettings(s), []);
  const [phase, setPhase] = useState<Phase>('prompt');
  const [prompt, setPrompt] = useState('');
  const [plan, setPlan] = useState<ExamBlueprint | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; section: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [prices, setPrices] = useState<Prices>(readPrices);
  const [priceText, setPriceText] = useState(() => ({ i: prices.inPerM?.toString() ?? '', o: prices.outPerM?.toString() ?? '' }));
  const stop = useRef(false);

  if (ai.loading && !ai.data) return <Loading />;
  const advice = modelAdvice(ai.data?.model);

  function savePrices(i: string, o: string) {
    setPriceText({ i, o });
    const next = { inPerM: toNum(i), outPerM: toNum(o) };
    setPrices(next);
    try {
      localStorage.setItem(PRICES_KEY, JSON.stringify(next));
    } catch {
      /* sem armazenamento: vale só nesta visita */
    }
  }

  async function makePlan() {
    setBusy(true);
    setError(null);
    try {
      setPlan(await generateExamPlan({ prompt: prompt.trim() }));
      setPhase('plan');
    } catch (err) {
      setError(aiErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  const patchSection = (i: number, p: Partial<ExamBlueprintSection>) =>
    setPlan((cur) => (cur ? { ...cur, sections: cur.sections.map((s, j) => (j === i ? { ...s, ...p } : s)) } : cur));

  async function generate() {
    if (!plan) return;
    stop.current = false;
    setPhase('generating');
    setError(null);
    setInfo(null);
    const got: Draft[] = [];
    const seen = new Set<string>();
    const total = plan.sections.reduce((n, s) => n + s.count, 0);
    try {
      for (const [si, section] of plan.sections.entries()) {
        let have = 0;
        const theme = `${plan.title} · ${section.name}${section.focus ? `: ${section.focus}` : ''}`.slice(0, 200);
        while (have < section.count && !stop.current) {
          setProgress({ done: got.length, total, section: section.name });
          const need = Math.min(QUESTIONS_PER_CALL, section.count - have);
          const r = await generateQuestions({
            theme,
            count: need,
            difficulty: section.difficulty,
            types: [...KIND_TYPES[section.kind]],
            avoid: got.filter((d) => d._s === si).slice(-40).map((d) => d.statementMd.slice(0, 300)),
          });
          let added = 0;
          for (const d of r.drafts) {
            const key = d.statementMd.trim().toLowerCase();
            if (!seen.has(key) && have < section.count) {
              seen.add(key);
              got.push({ ...d, _on: true, _s: si });
              have++;
              added++;
            }
          }
          setDrafts([...got]);
          if (added === 0) break;
        }
        if (stop.current) break;
      }
      const missing = total - got.length;
      if (missing > 0) setInfo(`A IA gerou ${got.length} de ${total} questões${stop.current ? ' (você parou a geração)' : ''}. Você pode aprovar assim, ou voltar ao plano e gerar de novo.`);
    } catch (err) {
      setError(got.length > 0 ? `${aiErrorText(err)} As ${got.length} questões já geradas foram mantidas para você revisar.` : aiErrorText(err));
    } finally {
      setDrafts([...got]);
      setProgress(null);
      setPhase(got.length > 0 ? 'review' : 'plan');
    }
  }

  async function approve() {
    if (!plan) return;
    const chosen = drafts.filter((d) => d._on);
    if (chosen.length === 0) return;
    setPhase('saving');
    setError(null);
    let trackName = '';
    try {
      trackName = `Simulado IA: ${plan.title}`.slice(0, 200);
      setInfo('Criando a trilha do simulado…');
      const track = await createTrack({ name: trackName, description: 'Simulado gerado por IA. Revise as questões: a IA pode errar.' });
      await updateTrack(track.id, { scoreMin: 0, scoreMax: 100, passScore: plan.passPercent });
      const topicOf = new Map<number, string>();
      for (const [si, s] of plan.sections.entries()) {
        if (chosen.some((d) => d._s === si)) topicOf.set(si, (await createTopic({ trackId: track.id, name: s.name })).id);
      }
      const ids: string[] = [];
      for (const [i, d] of chosen.entries()) {
        setInfo(`Salvando as questões (${i + 1} de ${chosen.length})…`);
        const { _on, _s, ...body } = d;
        void _on;
        const created = await createQuestion({ ...body, topicId: topicOf.get(_s) } as CreateQuestion);
        ids.push(created.id);
      }
      setInfo('Organizando em uma coleção…');
      const collName = `Simulado IA: ${plan.title}`.slice(0, 120);
      const existing = (await listCollections()).items.find((c) => c.name.toLowerCase() === collName.toLowerCase());
      const collection = existing ?? (await createCollection(collName));
      await bulkQuestions({ action: 'move', ids, collectionId: collection.id });
      setInfo('Montando o simulado…');
      const res = await createExam({
        examId: crypto.randomUUID(),
        trackId: track.id,
        mode: 'custom',
        questionCount: Math.min(200, chosen.length),
        topicIds: [...topicOf.values()],
        timeLimitS: plan.durationMin * 60,
      });
      void navigate(`/exams/${res.exam.id}`);
    } catch (err) {
      setError(`${aiErrorText(err)}${trackName ? ` O que já foi criado continua na trilha “${trackName}”.` : ''}`);
      setPhase('review');
    } finally {
      setInfo(null);
    }
  }

  const header = (
    <header className="mw-head">
      <Mascot size={84} mood="think" />
      <div>
        <h1>
          <Bot size={26} strokeWidth={1.75} aria-hidden="true" /> Simulado com IA
        </h1>
        <p className="muted">Descreva a prova que você quer. A IA propõe um plano, você aprova, revisa as questões e só então o simulado é criado.</p>
      </div>
    </header>
  );

  if (!ai.data?.configured) {
    return (
      <div className="page page-wide stack">
        {header}
        <AiLock title="Simulado com IA">
          <p className="muted">
            Prefere sem IA? Monte o simulado com as questões do seu banco em <Link to="/exams/new">Novo simulado</Link>.
          </p>
        </AiLock>
      </div>
    );
  }

  // ---------- 1. pedido ----------
  if (phase === 'prompt') {
    return (
      <div className="page page-wide stack">
        {header}

        <section className="panel stack exam-warn" role="note" aria-labelledby="warn-h">
          <h2 id="warn-h">
            <TriangleAlert size={20} strokeWidth={1.75} aria-hidden="true" /> Leia antes de usar
          </h2>
          <ul>
            <li>
              <strong>A IA não monta provas fielmente.</strong> Ela não reproduz provas oficiais nem as questões de nenhuma banca: cria questões novas, inspiradas no que você pedir.
            </li>
            <li>A IA pode errar fatos, gabaritos e explicações. Por isso você vê a prova inteira e aprova antes de ela ser salva.</li>
            <li>As questões ficam marcadas como geradas por IA. Use o simulado como treino, não como medida exata da prova real.</li>
          </ul>
        </section>

        <section className={`panel stack model-advice model-${advice.tier}`} aria-labelledby="model-h">
          <h2 id="model-h">Modelo de IA</h2>
          <p>{advice.text}</p>
          <p className="muted">Para montar provas, os mais indicados são: {RECOMMENDED_FOR_EXAMS.join(', ')}. Troque em Configurações → Inteligência artificial.</p>
        </section>

        <section className="panel stack" aria-labelledby="prompt-h">
          <h2 id="prompt-h">O que você quer?</h2>
          <label htmlFor="exam-prompt" className="sr-only">
            Pedido da prova
          </label>
          <textarea
            id="exam-prompt"
            rows={6}
            maxLength={4000}
            placeholder="Descreva a prova com suas palavras: assunto, nível, quantas questões, tempo, nota mínima, pesos por área, formato…"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
          <small className="muted">{prompt.length}/4000 caracteres</small>
          <div className="stack">
            <strong>Exemplos (clique para usar)</strong>
            <div className="opts">
              {EXAM_PROMPT_EXAMPLES.map((ex) => (
                <button key={ex.label} type="button" className="opt-btn" aria-pressed={prompt === ex.prompt} onClick={() => setPrompt(ex.prompt)}>
                  {ex.label}
                </button>
              ))}
            </div>
          </div>
          <details>
            <summary>Dicas para um bom pedido</summary>
            <ul>
              {EXAM_PROMPT_TIPS.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </details>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {busy && <Thinking text="Montando o plano da prova…" />}
          <p className="muted">Montar o plano usa 1 chamada pequena da sua chave (cerca de 2 mil tokens). As questões só são geradas depois que você aprovar o plano e ver o custo.</p>
          <div className="actions">
            <button type="button" className="primary lg" disabled={busy || prompt.trim().length < 10} onClick={() => void makePlan()}>
              {busy ? 'Montando…' : 'Montar o plano da prova'}
            </button>
          </div>
        </section>
      </div>
    );
  }

  // ---------- 2. plano, custo e aprovação ----------
  if ((phase === 'plan' || phase === 'generating') && plan) {
    const total = plan.sections.reduce((n, s) => n + s.count, 0);
    const cost = estimateExamCost(plan.sections.map((s) => s.count), prices);
    const tooMany = total > AI_EXAM_MAX_QUESTIONS;
    const generating = phase === 'generating';
    return (
      <div className="page page-wide stack">
        {header}
        <form
          className="mw-grid"
          onSubmit={(e) => {
            e.preventDefault();
            void generate();
          }}
        >
          <div className="mw-steps">
            <section className="panel stack" aria-labelledby="plan-h">
              <h2 id="plan-h">Plano da prova</h2>
              <p className="muted">Ajuste o que quiser. Nada foi gerado ainda: só o plano.</p>
              {plan.notes?.map((n) => (
                <p key={n} className="field-warn" role="note">
                  A IA assumiu: {n}
                </p>
              ))}
              <div className="mw-fields">
                <div>
                  <label htmlFor="pl-title">Nome do simulado</label>
                  <input id="pl-title" maxLength={120} value={plan.title} disabled={generating} onChange={(e) => setPlan({ ...plan, title: e.target.value })} />
                </div>
                <div>
                  <label htmlFor="pl-dur">Tempo (minutos)</label>
                  <input id="pl-dur" type="number" min={5} max={300} value={plan.durationMin} disabled={generating} onChange={(e) => setPlan({ ...plan, durationMin: Math.min(300, Math.max(5, Number(e.target.value) || 5)) })} />
                </div>
                <div>
                  <label htmlFor="pl-pass">Nota mínima (%)</label>
                  <input id="pl-pass" type="number" min={1} max={100} value={plan.passPercent} disabled={generating} onChange={(e) => setPlan({ ...plan, passPercent: Math.min(100, Math.max(1, Number(e.target.value) || 1)) })} />
                </div>
              </div>
              <ul className="sec-list">
                {plan.sections.map((s, i) => (
                  <li key={i} className="sec-row">
                    <div>
                      <label htmlFor={`sec-n-${i}`}>Seção {i + 1}</label>
                      <input id={`sec-n-${i}`} maxLength={120} value={s.name} disabled={generating} onChange={(e) => patchSection(i, { name: e.target.value })} />
                    </div>
                    <div>
                      <label htmlFor={`sec-c-${i}`}>Questões</label>
                      <input id={`sec-c-${i}`} type="number" min={1} max={AI_EXAM_MAX_QUESTIONS} value={s.count} disabled={generating} onChange={(e) => patchSection(i, { count: Math.min(AI_EXAM_MAX_QUESTIONS, Math.max(1, Number(e.target.value) || 1)) })} />
                    </div>
                    <div>
                      <label htmlFor={`sec-d-${i}`}>Dificuldade</label>
                      <select id={`sec-d-${i}`} value={s.difficulty} disabled={generating} onChange={(e) => patchSection(i, { difficulty: e.target.value as ExamBlueprintSection['difficulty'] })}>
                        {(Object.keys(DIFF_LABEL) as (keyof typeof DIFF_LABEL)[]).map((d) => (
                          <option key={d} value={d}>
                            {DIFF_LABEL[d]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`sec-k-${i}`}>Formato</label>
                      <select id={`sec-k-${i}`} value={s.kind} disabled={generating} onChange={(e) => patchSection(i, { kind: e.target.value as ExamBlueprintSection['kind'] })}>
                        {(Object.keys(KIND_LABEL) as (keyof typeof KIND_LABEL)[]).map((k) => (
                          <option key={k} value={k}>
                            {KIND_LABEL[k]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      className="icon-btn danger"
                      aria-label={`Remover a seção ${s.name}`}
                      disabled={generating || plan.sections.length <= 1}
                      onClick={() => setPlan({ ...plan, sections: plan.sections.filter((_, j) => j !== i) })}
                    >
                      <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <div className="sec-focus">
                      <label htmlFor={`sec-f-${i}`}>O que cobrir (opcional)</label>
                      <input id={`sec-f-${i}`} maxLength={300} value={s.focus ?? ''} disabled={generating} onChange={(e) => patchSection(i, { focus: e.target.value })} />
                    </div>
                  </li>
                ))}
              </ul>
              <div className="actions">
                <button
                  type="button"
                  disabled={generating || plan.sections.length >= AI_EXAM_MAX_SECTIONS}
                  onClick={() => setPlan({ ...plan, sections: [...plan.sections, { name: 'Nova seção', count: 5, difficulty: 'mixed', kind: 'single' }] })}
                >
                  <Plus size={16} strokeWidth={1.75} aria-hidden="true" /> Adicionar seção
                </button>
              </div>
            </section>
          </div>

          <aside className="mw-side panel stack" aria-labelledby="cost-h">
            <h2 id="cost-h">Custo estimado</h2>
            <p className="mw-big">
              <strong>{total}</strong> questões
            </p>
            <ul className="routine">
              <li>
                <span>{cost.calls}</span>
                chamadas à IA (lotes de {QUESTIONS_PER_CALL})
              </li>
              <li>
                <span>{formatTokens(cost.inputTokens)}</span>
                tokens de entrada
              </li>
              <li>
                <span>{formatTokens(cost.outputTokens)}</span>
                tokens de saída
              </li>
              <li>
                <span>~{cost.minutes} min</span>
                de espera
              </li>
            </ul>
            {cost.usd !== null ? (
              <p className="success" role="status">
                Custo aproximado: <strong>{formatUsd(cost.usd)}</strong>
              </p>
            ) : (
              <p className="muted">Informe o preço do seu modelo para ver o valor em dólar.</p>
            )}
            <details>
              <summary>Preço do meu modelo (opcional)</summary>
              <div className="mw-fields">
                <div>
                  <label htmlFor="price-in">US$ por 1 milhão de tokens de entrada</label>
                  <input id="price-in" inputMode="decimal" placeholder="ex.: 1,25" value={priceText.i} onChange={(e) => savePrices(e.target.value, priceText.o)} />
                </div>
                <div>
                  <label htmlFor="price-out">US$ por 1 milhão de tokens de saída</label>
                  <input id="price-out" inputMode="decimal" placeholder="ex.: 10" value={priceText.o} onChange={(e) => savePrices(priceText.i, e.target.value)} />
                </div>
              </div>
              <p className="muted">Veja os preços na página do seu provedor. É uma estimativa: o consumo real pode variar.</p>
            </details>
            {advice.tier === 'light' && (
              <p className="field-warn" role="note">
                {advice.text}
              </p>
            )}
            {tooMany && (
              <p className="error" role="alert">
                O máximo é {AI_EXAM_MAX_QUESTIONS} questões por simulado.
              </p>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {generating && progress && (
              <div className="stack" role="status">
                <div className="plan-prog" role="progressbar" aria-valuenow={Math.round((progress.done / Math.max(1, total)) * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <span style={{ width: `${Math.round((progress.done / Math.max(1, total)) * 100)}%` }} />
                </div>
                <p className="muted">
                  {progress.done} de {total} questões · {progress.section}
                </p>
                <button type="button" onClick={() => (stop.current = true)}>
                  Parar e revisar o que já veio
                </button>
              </div>
            )}
            {!generating && (
              <>
                <button type="submit" className="primary lg" disabled={tooMany || total < 1 || plan.title.trim() === ''}>
                  Gerar {total} questões
                </button>
                <button type="button" onClick={() => setPhase('prompt')}>
                  Voltar ao pedido
                </button>
              </>
            )}
          </aside>
        </form>
      </div>
    );
  }

  // ---------- 3. revisão e aprovação ----------
  if ((phase === 'review' || phase === 'saving') && plan) {
    const kept = drafts.filter((d) => d._on).length;
    const planned = plan.sections.reduce((n, s) => n + s.count, 0);
    const saving = phase === 'saving';
    return (
      <div className="page page-wide stack">
        {header}
        <section className="panel stack" aria-labelledby="rev-h">
          <h2 id="rev-h">Revise antes de salvar: {plan.title}</h2>
          <p>
            {kept} de {drafts.length} questões selecionadas (planejadas: {planned}) · {plan.durationMin} min · nota mínima {plan.passPercent}%.
          </p>
          <p className="field-warn" role="note">
            Confira os enunciados, o gabarito e as explicações: a IA pode errar. Desmarque o que não quiser. Nada foi salvo ainda.
          </p>
          {info && (
            <p className="muted" role="status">
              {info}
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="actions">
            <button type="button" className="primary lg" disabled={saving || kept === 0} onClick={() => void approve()}>
              {saving ? 'Criando…' : `Aprovar e criar o simulado (${kept} questões)`}
            </button>
            <button type="button" disabled={saving} onClick={() => setPhase('plan')}>
              Voltar ao plano
            </button>
            <button
              type="button"
              className="danger"
              disabled={saving}
              onClick={() => {
                setDrafts([]);
                setPlan(null);
                setPhase('prompt');
              }}
            >
              Descartar tudo
            </button>
          </div>
        </section>

        {plan.sections.map((s, si) => {
          const list = drafts.map((d, i) => ({ d, i })).filter(({ d }) => d._s === si);
          if (list.length === 0) return null;
          return (
            <details key={si} className="panel stack" open={si === 0}>
              <summary>
                <strong>{s.name}</strong> · {list.filter(({ d }) => d._on).length}/{list.length} questões
              </summary>
              <ol className="q-list">
                {list.map(({ d, i }) => (
                  <li key={i} className="q-card" style={{ opacity: d._on ? 1 : 0.5 }}>
                    <label className="check">
                      <input type="checkbox" checked={d._on} disabled={saving} onChange={() => setDrafts((all) => all.map((x, j) => (j === i ? { ...x, _on: !x._on } : x)))} />
                      <strong>{d.statementMd}</strong>
                    </label>
                    {d.type === 'true_false' ? (
                      <p className="muted">Gabarito: {d.correctAnswer ? 'Verdadeiro' : 'Falso'}</p>
                    ) : (
                      'options' in d && <p className="muted">Gabarito: {d.options.filter((o) => o.isCorrect).map((o) => o.textMd).join('; ')}</p>
                    )}
                    <details>
                      <summary>Alternativas e explicação</summary>
                      {d.type !== 'true_false' && 'options' in d && (
                        <ul className="exam-opts">
                          {d.options.map((o, k) => (
                            <li key={k} data-correct={o.isCorrect}>
                              <span aria-hidden="true">{o.isCorrect ? '✓' : '·'}</span> {o.textMd}
                              {o.isCorrect && <span className="sr-only"> (correta)</span>}
                            </li>
                          ))}
                        </ul>
                      )}
                      {d.explanationMd && <p>{d.explanationMd}</p>}
                    </details>
                  </li>
                ))}
              </ol>
            </details>
          );
        })}
      </div>
    );
  }

  return null;
}
