import { useMemo, useState } from 'react';
import type { Topic } from '@cortex/shared';
import { listTopics } from '../api/topics';
import { listTracks } from '../api/tracks';
import { errorText, useLoad } from '../hooks/useLoad';
import { flattenTopics } from './topicTree';

interface Props {
  idPrefix: string;
  value: string[];
  onChange: (ids: string[]) => void;
}

interface Catalog {
  tracks: { id: string; name: string }[];
  topicsByTrack: Record<string, Topic[]>;
}

async function loadCatalog(signal: AbortSignal): Promise<Catalog> {
  const { items } = await listTracks(signal);
  const lists = await Promise.all(items.map((t) => listTopics(t.id, signal)));
  const topicsByTrack: Record<string, Topic[]> = {};
  items.forEach((t, i) => (topicsByTrack[t.id] = lists[i]!.items));
  return { tracks: items.map((t) => ({ id: t.id, name: t.name })), topicsByTrack };
}

export function TopicPicker({ idPrefix, value, onChange }: Props) {
  const { data, error, loading } = useLoad(loadCatalog, []);
  const [trackId, setTrackId] = useState('');
  const activeTrack = trackId || data?.tracks[0]?.id || '';

  const rows = useMemo(
    () => flattenTopics(data?.topicsByTrack[activeTrack] ?? []),
    [data, activeTrack],
  );
  const names = useMemo(() => {
    const map = new Map<string, string>();
    for (const list of Object.values(data?.topicsByTrack ?? {}))
      for (const t of list) map.set(t.id, t.name);
    return map;
  }, [data]);

  function toggle(id: string) {
    onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  }

  if (loading && !data)
    return (
      <p className="status" role="status">
        Carregando temas…
      </p>
    );
  if (error) {
    return (
      <p className="error" role="alert">
        {errorText(error)}
      </p>
    );
  }
  if (!data || data.tracks.length === 0) {
    return (
      <p className="muted">
        Nenhuma trilha cadastrada. Crie uma em Trilhas para classificar notas.
      </p>
    );
  }

  return (
    <fieldset className="topic-picker">
      <legend>Temas</legend>
      {value.length > 0 && (
        <div className="chips">
          {value.map((id) => (
            <span key={id} className="chip">
              {names.get(id) ?? 'Tema'}
              <button
                type="button"
                aria-label={`Remover tema ${names.get(id) ?? ''}`}
                onClick={() => toggle(id)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <label htmlFor={`${idPrefix}-track`}>Trilha</label>
      <select
        id={`${idPrefix}-track`}
        value={activeTrack}
        onChange={(e) => setTrackId(e.target.value)}
      >
        {data.tracks.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      {rows.length === 0 ? (
        <p className="muted">Esta trilha ainda não tem temas.</p>
      ) : (
        <ul className="topic-checks">
          {rows.map(({ topic, depth }) => (
            <li key={topic.id} style={{ paddingLeft: `${depth * 1.25}rem` }}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={value.includes(topic.id)}
                  onChange={() => toggle(topic.id)}
                />
                {topic.name}
              </label>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
