import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { FormEvent } from 'react';
import { validateScale } from '@cortex/shared';
import type { Domain, Topic, Track } from '@cortex/shared';
import {
  createDomain,
  createTrack,
  deleteDomain,
  deleteTrack,
  listTracks,
  updateDomain,
  updateTrack,
} from '../api/tracks';
import { ApiError } from '../api/client';
import { createTopic, deleteTopic, listTopics, updateTopic } from '../api/topics';
import { descendantIds, flattenTopics } from '../components/topicTree';
import { errorText, useLoad } from '../hooks/useLoad';
import { diffExamConfig, toTimeLimitS } from './examLogic';
import { EmptyState } from '../components/EmptyState';
import { Loading } from '../components/Loading';

export function TracksPage() {
  const { data, error, loading, reload } = useLoad(listTracks, []);
  // A trilha aberta vive na URL: só abre o que a pessoa clicou, e recarregar/voltar mantém a escolha.
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('trilha');
  const setSelectedId = (id: string | null) =>
    setParams(id ? { trilha: id } : {}, { replace: true });
  const [created, setCreated] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tracks = data?.items ?? [];
  const selected = tracks.find((t) => t.id === selectedId) ?? null;

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setFormError(null);
    try {
      const t = await createTrack({ name });
      setName('');
      // Não abre sozinha: aparece na lista e a pessoa escolhe quando quiser configurá-la.
      setCreated(t.name);
      reload();
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <h1>Trilhas</h1>
      <form className="inline-form" onSubmit={(e) => void onCreate(e)}>
        <div className="grow">
          <label htmlFor="new-track">Nova trilha</label>
          <input
            id="new-track"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={200}
            required
          />
        </div>
        <button type="submit" className="primary" disabled={busy}>
          Criar
        </button>
      </form>
      {formError && (
        <p className="error" role="alert">
          {formError}
        </p>
      )}
      {loading && !data && (
        <Loading />
      )}
      {error !== null && (
        <p className="error" role="alert">
          {errorText(error)}
        </p>
      )}
      {created && (
        <p className="success" role="status">
          Trilha “{created}” criada. Clique nela na lista para configurar a prova, os domínios e os temas.
        </p>
      )}
      {data && tracks.length === 0 && (
        <EmptyState title="Nenhuma trilha ainda" mood="sleepy">
          Uma trilha é o que você está estudando (uma certificação, um concurso, uma matéria). Crie a primeira acima.
        </EmptyState>
      )}
      {tracks.length > 0 && (
        <div className="split">
          <nav aria-label="Trilhas">
            <ul className="list">
              {tracks.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    className={t.id === selected?.id ? 'list-item active' : 'list-item'}
                    aria-current={t.id === selected?.id}
                    onClick={() => {
                      setCreated(null);
                      setSelectedId(t.id);
                    }}
                  >
                    {t.name}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          {selected ? (
            <TrackDetail key={selected.id} track={selected} onChanged={reload} />
          ) : (
            <p className="muted track-placeholder">Escolha uma trilha na lista para ver e editar os detalhes.</p>
          )}
        </div>
      )}
    </div>
  );
}

function TrackDetail({ track, onChanged }: { track: Track; onChanged: () => void }) {
  const [name, setName] = useState(track.name);
  const [description, setDescription] = useState(track.description ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function onSave(e: FormEvent) {
    e.preventDefault();
    void run(() => updateTrack(track.id, { name, description: description.trim() || null }));
  }

  function onDelete() {
    if (
      !window.confirm(
        `Excluir a trilha "${track.name}"? Isso remove a trilha e seus temas. Notas e cards continuam existindo, mas perdem o vínculo com esses temas. Isso também apaga o histórico de simulados e sessões de estudo desta trilha. Não dá para desfazer.`,
      )
    )
      return;
    void run(() => deleteTrack(track.id));
  }

  return (
    <section className="panel" aria-label={`Trilha ${track.name}`}>
      <form onSubmit={onSave} className="stack">
        <label htmlFor="track-name">Nome</label>
        <input
          id="track-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={200}
          required
        />
        <label htmlFor="track-desc">Descrição</label>
        <textarea
          id="track-desc"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={2000}
        />
        <div className="actions">
          <button type="submit" className="primary" disabled={busy}>
            Salvar
          </button>
          <button type="button" className="danger" onClick={onDelete} disabled={busy}>
            Excluir trilha
          </button>
        </div>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <ExamConfigSection track={track} onChanged={onChanged} />
      <DomainsSection track={track} onChanged={onChanged} />
      <TopicsSection track={track} />
    </section>
  );
}

const intOrNaN = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : NaN);

function ExamConfigSection({ track, onChanged }: { track: Track; onChanged: () => void }) {
  const [examDate, setExamDate] = useState(track.examDate ?? '');
  const [target, setTarget] = useState(track.targetScore?.toString() ?? '');
  const [min, setMin] = useState(String(track.scoreMin));
  const [pass, setPass] = useState(String(track.passScore));
  const [max, setMax] = useState(String(track.scoreMax));
  const [count, setCount] = useState(track.examQuestionCount?.toString() ?? '');
  const [minutes, setMinutes] = useState(
    track.examTimeLimitS != null ? String(Math.round(track.examTimeLimitS / 60)) : '',
  );
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSave(e: FormEvent) {
    e.preventDefault();
    setSaved(false);
    const minN = intOrNaN(min);
    const passN = intOrNaN(pass);
    const maxN = intOrNaN(max);
    const targetN = target.trim() === '' ? null : intOrNaN(target);
    const countN = count.trim() === '' ? null : intOrNaN(count);
    const limit = toTimeLimitS(minutes);
    if ([minN, passN, maxN].some(Number.isNaN) || (targetN !== null && Number.isNaN(targetN))) {
      setError(
        [minN, passN, maxN].some(Number.isNaN)
          ? errorText(new ApiError(400, 'invalid_scale'))
          : errorText(new ApiError(400, 'invalid_target_score')),
      );
      return;
    }
    const scaleError = validateScale({ min: minN, pass: passN, max: maxN, target: targetN });
    if (scaleError) {
      setError(errorText(new ApiError(400, scaleError)));
      return;
    }
    if (countN !== null && (Number.isNaN(countN) || countN < 1 || countN > 200)) {
      setError('O número padrão de questões deve ser de 1 a 200.');
      return;
    }
    if (limit === 'invalid') {
      setError('O tempo padrão deve ser um número inteiro de minutos entre 1 e 360.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const changes = diffExamConfig(track, {
        examDate: examDate || null,
        targetScore: targetN,
        scoreMin: minN,
        passScore: passN,
        scoreMax: maxN,
        examQuestionCount: countN,
        examTimeLimitS: limit,
      });
      if (Object.keys(changes).length > 0) {
        await updateTrack(track.id, changes);
        onChanged();
      }
      setSaved(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="subsection" aria-labelledby="exam-cfg-h">
      <h2 id="exam-cfg-h">Prova e simulados</h2>
      <form className="exam-config" onSubmit={(e) => void onSave(e)} noValidate>
        <div>
          <label htmlFor="cfg-date">Data da prova</label>
          <input id="cfg-date" type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
        </div>
        <div>
          <label htmlFor="cfg-target">Meta de nota (opcional)</label>
          <input id="cfg-target" inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value)} />
        </div>
        <div>
          <label htmlFor="cfg-min">Escala: mínimo</label>
          <input id="cfg-min" inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value)} />
        </div>
        <div>
          <label htmlFor="cfg-pass">Escala: aprovação</label>
          <input id="cfg-pass" inputMode="numeric" value={pass} onChange={(e) => setPass(e.target.value)} />
        </div>
        <div>
          <label htmlFor="cfg-max">Escala: máximo</label>
          <input id="cfg-max" inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} />
        </div>
        <div>
          <label htmlFor="cfg-count">Questões por simulado (padrão)</label>
          <input id="cfg-count" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} />
        </div>
        <div>
          <label htmlFor="cfg-minutes">Tempo padrão em minutos (vazio = sem limite)</label>
          <input
            id="cfg-minutes"
            inputMode="numeric"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
        </div>
        <div className="actions">
          <button type="submit" className="primary" disabled={busy}>
            Salvar prova
          </button>
        </div>
      </form>
      <p className="muted">A escala é copiada para cada simulado ao criá-lo; mudar depois não altera notas antigas.</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {saved && !error && (
        <p className="success" role="status">
          Configuração da prova salva.
        </p>
      )}
    </section>
  );
}

function DomainsSection({ track, onChanged }: { track: Track; onChanged: () => void }) {
  const [name, setName] = useState('');
  const [weight, setWeight] = useState('0');
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<unknown>): Promise<boolean> {
    setError(null);
    try {
      await fn();
      onChanged();
      return true;
    } catch (err) {
      setError(errorText(err));
      return false;
    }
  }

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    const ok = await run(() => createDomain(track.id, { name, weightPercent: Number(weight) }));
    if (ok) {
      setName('');
      setWeight('0');
    }
  }

  return (
    <section className="subsection" aria-labelledby="domains-h">
      <h2 id="domains-h">Domínios</h2>
      {track.domains.length > 0 && track.weightTotal !== 100 && (
        <p className="warning" role="status">
          A soma dos pesos é {track.weightTotal}%, e não 100%.
        </p>
      )}
      {track.domains.length === 0 && <p className="muted">Nenhum domínio.</p>}
      <ul className="rows">
        {track.domains.map((d) => (
          <DomainRow key={`${d.id}:${d.name}:${d.weightPercent}`} domain={d} run={run} />
        ))}
      </ul>
      <form className="inline-form" onSubmit={(e) => void onAdd(e)}>
        <div className="grow">
          <label htmlFor="dom-name">Novo domínio</label>
          <input
            id="dom-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={200}
            required
          />
        </div>
        <div className="narrow">
          <label htmlFor="dom-weight">Peso %</label>
          <input
            id="dom-weight"
            type="number"
            min={0}
            max={100}
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            required
          />
        </div>
        <button type="submit">Adicionar</button>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function DomainRow({
  domain,
  run,
}: {
  domain: Domain;
  run: (fn: () => Promise<unknown>) => Promise<boolean>;
}) {
  const [name, setName] = useState(domain.name);
  const [weight, setWeight] = useState(String(domain.weightPercent));
  return (
    <li className="row">
      <input
        aria-label={`Nome do domínio ${domain.name}`}
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={200}
      />
      <input
        className="narrow"
        aria-label={`Peso % do domínio ${domain.name}`}
        type="number"
        min={0}
        max={100}
        value={weight}
        onChange={(e) => setWeight(e.target.value)}
      />
      <button
        type="button"
        onClick={() =>
          void run(() => updateDomain(domain.id, { name, weightPercent: Number(weight) }))
        }
      >
        Salvar
      </button>
      <button
        type="button"
        className="danger"
        onClick={() => {
          if (window.confirm(`Excluir o domínio "${domain.name}"?`))
            void run(() => deleteDomain(domain.id));
        }}
      >
        Excluir
      </button>
    </li>
  );
}

function TopicsSection({ track }: { track: Track }) {
  const { data, error, loading, reload } = useLoad((s) => listTopics(track.id, s), [track.id]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [domainId, setDomainId] = useState('');

  const topics = useMemo(() => data?.items ?? [], [data]);
  const rows = useMemo(() => flattenTopics(topics), [topics]);

  async function run(fn: () => Promise<unknown>): Promise<boolean> {
    setActionError(null);
    try {
      await fn();
      reload();
      return true;
    } catch (err) {
      setActionError(errorText(err));
      return false;
    }
  }

  async function onAddRoot(e: FormEvent) {
    e.preventDefault();
    const ok = await run(() =>
      createTopic({ trackId: track.id, name, domainId: domainId || null }),
    );
    if (ok) setName('');
  }

  return (
    <section className="subsection" aria-labelledby="topics-h">
      <h2 id="topics-h">Temas</h2>
      {loading && !data && (
        <p className="status" role="status">
          Carregando temas…
        </p>
      )}
      {error !== null && (
        <p className="error" role="alert">
          {errorText(error)}
        </p>
      )}
      {data && rows.length === 0 && <p className="muted">Nenhum tema nesta trilha.</p>}
      <ul className="rows tree">
        {rows.map(({ topic, depth }) => (
          <TopicItem
            key={`${topic.id}:${topic.name}:${topic.parentId}`}
            topic={topic}
            depth={depth}
            topics={topics}
            track={track}
            run={run}
          />
        ))}
      </ul>
      <form className="inline-form" onSubmit={(e) => void onAddRoot(e)}>
        <div className="grow">
          <label htmlFor="topic-name">Novo tema (raiz)</label>
          <input
            id="topic-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={200}
            required
          />
        </div>
        <div className="grow">
          <label htmlFor="topic-domain">Domínio</label>
          <select id="topic-domain" value={domainId} onChange={(e) => setDomainId(e.target.value)}>
            <option value="">Sem domínio</option>
            {track.domains.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <button type="submit">Adicionar</button>
      </form>
      {actionError && (
        <p className="error" role="alert">
          {actionError}
        </p>
      )}
    </section>
  );
}

type Mode = 'view' | 'rename' | 'move' | 'add';

function TopicItem({
  topic,
  depth,
  topics,
  track,
  run,
}: {
  topic: Topic;
  depth: number;
  topics: Topic[];
  track: Track;
  run: (fn: () => Promise<unknown>) => Promise<boolean>;
}) {
  const [mode, setMode] = useState<Mode>('view');
  const [text, setText] = useState(topic.name);
  const [parent, setParent] = useState(topic.parentId ?? '');

  const movable = useMemo(() => {
    const blocked = descendantIds(topics, topic.id);
    return flattenTopics(topics).filter((r) => !blocked.has(r.topic.id));
  }, [topics, topic.id]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    let ok = false;
    if (mode === 'rename') ok = await run(() => updateTopic(topic.id, { name: text }));
    else if (mode === 'move')
      ok = await run(() => updateTopic(topic.id, { parentId: parent || null }));
    else if (mode === 'add')
      ok = await run(() =>
        createTopic({
          trackId: track.id,
          parentId: topic.id,
          domainId: topic.domainId,
          name: text,
        }),
      );
    if (ok) setMode('view');
  }

  return (
    <li style={{ paddingLeft: `${depth * 1.25}rem` }} className="tree-item">
      {mode === 'view' ? (
        <div className="row">
          <span className="grow">{topic.name}</span>
          <button
            type="button"
            aria-label={`Adicionar subtema em ${topic.name}`}
            onClick={() => {
              setText('');
              setMode('add');
            }}
          >
            + Subtema
          </button>
          <button
            type="button"
            aria-label={`Renomear ${topic.name}`}
            onClick={() => {
              setText(topic.name);
              setMode('rename');
            }}
          >
            Renomear
          </button>
          <button type="button" aria-label={`Mover ${topic.name}`} onClick={() => setMode('move')}>
            Mover
          </button>
          <button
            type="button"
            className="danger"
            aria-label={`Excluir ${topic.name}`}
            onClick={() => {
              if (
                window.confirm(
                  `Excluir o tema "${topic.name}"? Notas e cards continuam existindo, mas perdem o vínculo com este tema. Não dá para desfazer.`,
                )
              )
                void run(() => deleteTopic(topic.id));
            }}
          >
            Excluir
          </button>
        </div>
      ) : (
        <form className="row" onSubmit={(e) => void submit(e)}>
          {mode === 'move' ? (
            <select
              aria-label={`Novo pai de ${topic.name}`}
              className="grow"
              value={parent}
              onChange={(e) => setParent(e.target.value)}
            >
              <option value="">(raiz)</option>
              {movable.map((r) => (
                <option key={r.topic.id} value={r.topic.id}>
                  {'— '.repeat(r.depth)}
                  {r.topic.name}
                </option>
              ))}
            </select>
          ) : (
            <input
              aria-label={
                mode === 'add' ? `Nome do subtema de ${topic.name}` : `Novo nome de ${topic.name}`
              }
              className="grow"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={200}
              required
              autoFocus
            />
          )}
          <button type="submit" className="primary">
            {mode === 'add' ? 'Adicionar' : 'Salvar'}
          </button>
          <button type="button" onClick={() => setMode('view')}>
            Cancelar
          </button>
        </form>
      )}
    </li>
  );
}
