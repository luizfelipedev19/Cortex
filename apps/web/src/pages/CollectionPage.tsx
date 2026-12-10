import { useEffect, useState } from 'react';
import { Lock, Stamp as StampIcon } from 'lucide-react';
import { RARITY_LABEL, ROOM_SLOTS, SLOT_LABEL } from '@cortex/shared';
import type { RewardItem, Rewards, RoomLayout, RoomSlot } from '@cortex/shared';
import { getRewards, saveRoom } from '../api/engagement';
import { errorText, useLoad } from '../hooks/useLoad';
import { Loading } from '../components/Loading';
import { Mascot } from '../components/Mascot';
import { Room, RoomItemArt } from '../components/RoomArt';

const TIER_LABEL = { none: 'Sem selo', bronze: 'Bronze', silver: 'Prata', gold: 'Ouro' } as const;
const SEEN_KEY = 'cortexo:seen-items';

function readSeen(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function Collection({ initial }: { initial: Rewards }) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [seen] = useState(readSeen);

  // Marca tudo o que está liberado como visto ao sair da página: na próxima visita só o que for novo ganha o selo.
  useEffect(() => {
    return () => {
      try {
        localStorage.setItem(SEEN_KEY, JSON.stringify(data.items.filter((i) => i.unlocked).map((i) => i.id)));
      } catch {
        /* sem armazenamento: o selo "novo" só reaparece */
      }
    };
  }, [data.items]);

  async function place(slot: RoomSlot, id: string | null) {
    const next: RoomLayout = { ...data.room, [slot]: id };
    const before = data;
    setData({ ...data, room: next });
    setError(null);
    try {
      setData(await saveRoom(next));
    } catch (err) {
      setData(before);
      setError(errorText(err));
    }
  }

  const unlocked = data.items.filter((i) => i.unlocked).length;
  const byRarity: RewardItem[] = [...data.items].sort((a, b) => ['common', 'rare', 'epic', 'legendary'].indexOf(a.rarity) - ['common', 'rare', 'epic', 'legendary'].indexOf(b.rarity));

  return (
    <div className="page stack page-wide">
      <h1>Coleção do Gato Gênio</h1>

      <section className="panel cat-hero" aria-labelledby="cat-evo">
        <div className="cat-hero-art">
          <Mascot size={150} stage={data.stage.id} mood="cheer" />
        </div>
        <div className="stack">
          <h2 id="cat-evo">
            {data.stage.name} · nível {data.level}
          </h2>
          <p className="muted">
            {data.title}. {data.nextStage ? `Evolui para ${data.nextStage.name} no nível ${data.nextStage.level}.` : 'Ele já está na forma máxima.'}
          </p>
        </div>
      </section>

      <section className="stack" aria-labelledby="room-title">
        <h2 id="room-title">Sala do gato</h2>
        <div className="room-layout">
          <Room layout={data.room} stage={data.stage.id} label={`Sala do gato com ${Object.values(data.room).filter(Boolean).length} itens`} />
          <div className="room-pickers">
            {ROOM_SLOTS.map((slot) => {
              const options = data.items.filter((i) => i.slot === slot && i.unlocked);
              return (
                <div key={slot} className="stack">
                  <label htmlFor={`slot-${slot}`}>{SLOT_LABEL[slot]}</label>
                  <select id={`slot-${slot}`} value={data.room[slot] ?? ''} disabled={options.length === 0} onChange={(e) => void place(slot, e.target.value || null)}>
                    <option value="">{options.length === 0 ? 'Nenhum item liberado' : 'Vazio'}</option>
                    {options.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} ({RARITY_LABEL[o.rarity]})
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>

      <section className="stack" aria-labelledby="items-title">
        <h2 id="items-title">Itens ({unlocked} de {data.items.length})</h2>
        <ul className="loot">
          {byRarity.map((i) => (
            <li key={i.id} data-rarity={i.rarity} data-locked={!i.unlocked}>
              <span className="loot-art">{i.unlocked ? <RoomItemArt id={i.id} size={56} /> : <Lock size={26} strokeWidth={1.75} aria-hidden="true" />}</span>
              <strong>{i.unlocked ? i.name : '???'}</strong>
              <span className="muted">
                {RARITY_LABEL[i.rarity]} · {SLOT_LABEL[i.slot]}
              </span>
              <span className="muted">{i.unlocked ? '' : i.hint}</span>
              {i.unlocked && !seen.includes(i.id) && <span className="badge-new">Novo!</span>}
            </li>
          ))}
        </ul>
      </section>

      <section className="stack" aria-labelledby="passport-title">
        <h2 id="passport-title">
          <StampIcon size={20} strokeWidth={1.75} aria-hidden="true" /> Passaporte de temas
        </h2>
        <p className="muted">
          Cada tema ganha um selo pelo que você domina nas questões: Bronze com 20 respostas e 70% de acerto, Prata com 60 e 80%, Ouro com 150 e 90%.
        </p>
        {data.stamps.length === 0 ? (
          <p className="muted">Responda questões de um tema para começar o seu passaporte.</p>
        ) : (
          <ul className="stamps">
            {data.stamps.map((s) => (
              <li key={s.topicId} data-tier={s.tier}>
                <span className="stamp-medal" aria-hidden="true">
                  {s.tier === 'none' ? '·' : '★'}
                </span>
                <strong>{s.name}</strong>
                <span>
                  {TIER_LABEL[s.tier]} · {s.attempts} respostas · {s.accuracy}% de acerto
                </span>
                {s.next && (
                  <span className="muted">
                    Próximo, {TIER_LABEL[s.next.tier]}: {s.next.attempts} respostas com {s.next.accuracy}% ({Math.max(0, s.next.attempts - s.attempts)} a mais)
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function CollectionPage() {
  const { data, error, loading } = useLoad((s) => getRewards(s), []);
  if (loading && !data) return <Loading />;
  if (error !== null || !data) {
    return (
      <p className="error" role="alert">
        {errorText(error)}
      </p>
    );
  }
  return <Collection initial={data} />;
}
