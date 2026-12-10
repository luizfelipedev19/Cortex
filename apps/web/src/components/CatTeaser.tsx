import { Link } from 'react-router';
import { ROOM_ITEMS, catStageFor, levelFor, nextCatStage } from '@cortex/shared';
import { Mascot } from './Mascot';

/** O que vem a seguir na coleção: o próximo item da sala e a próxima forma do gato. Leva à página da coleção. */
export function CatTeaser({ xp }: { xp: number }) {
  const data = { level: levelFor(xp).level };
  const stage = catStageFor(data.level);
  const nextItem = ROOM_ITEMS.filter((i) => i.level !== undefined && i.level > data.level).sort((a, b) => a.level! - b.level!)[0];
  const evo = nextCatStage(data.level);
  const goals = [
    nextItem && `${nextItem.name}: nível ${nextItem.level} (faltam ${nextItem.level! - data.level})`,
    evo && `Gato ${evo.name}: nível ${evo.from} (faltam ${evo.from - data.level})`,
  ].filter(Boolean);
  return (
    <section className="panel cat-teaser" aria-labelledby="cat-teaser-title">
      <Mascot size={72} stage={stage.id} />
      <div className="stack">
        <h2 id="cat-teaser-title">
          Gato {stage.name} · nível {data.level}
        </h2>
        {goals.length > 0 ? <p className="muted">Próximas conquistas: {goals.join(' · ')}.</p> : <p className="muted">Você já liberou tudo o que dá por nível. Falta só fechar as conquistas.</p>}
        <div>
          <Link to="/collection">Ver coleção e sala do gato</Link>
        </div>
      </div>
    </section>
  );
}
