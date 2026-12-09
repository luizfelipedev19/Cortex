import { getActivity } from '../api/engagement';
import { errorText, useLoad } from '../hooks/useLoad';

const WEEKS = 12;
const CELL = 14;
const GAP = 4;
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** 0 = nada; 1-4 por faixas de minutos estudados. */
export function heatLevel(ms: number): 0 | 1 | 2 | 3 | 4 {
  const min = ms / 60_000;
  if (min <= 0) return 0;
  if (min < 10) return 1;
  if (min < 30) return 2;
  if (min < 60) return 3;
  return 4;
}

const dateKey = (d: Date) => d.toISOString().slice(0, 10);

/** Últimas 12 semanas de estudo, uma célula por dia (estilo "contribuições" do GitHub). */
export function ActivityHeatmap() {
  const { data, error } = useLoad((s) => getActivity(WEEKS * 7, s), []);
  if (error !== null) {
    return (
      <p className="error" role="alert">
        {errorText(error)}
      </p>
    );
  }
  if (!data) return null;

  const ms = new Map(data.items.map((i) => [i.date, i.ms]));
  const end = new Date(`${data.to}T00:00:00Z`);
  // Começa no domingo da primeira semana para as colunas ficarem alinhadas.
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - (WEEKS * 7 - 1) - end.getUTCDay() + end.getUTCDay());
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());

  const cells: { key: string; col: number; row: number; ms: number; future: boolean }[] = [];
  const months: { col: number; label: string }[] = [];
  let lastMonth = -1;
  for (let i = 0; i < (WEEKS + 1) * 7; i++) {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() + i);
    const key = dateKey(d);
    const col = Math.floor(i / 7);
    if (d.getUTCDay() === 0 && d.getUTCMonth() !== lastMonth) {
      months.push({ col, label: MONTHS[d.getUTCMonth()]! });
      lastMonth = d.getUTCMonth();
    }
    cells.push({ key, col, row: d.getUTCDay(), ms: ms.get(key) ?? 0, future: key > data.to });
  }
  const width = (WEEKS + 1) * (CELL + GAP);
  const total = data.items.reduce((n, i) => n + i.ms, 0);
  const days = data.items.length;

  return (
    <section className="stack" aria-labelledby="heat-title">
      <h2 id="heat-title">Seus dias de estudo</h2>
      <p className="muted">
        {days === 0
          ? 'Ainda não há dias registrados. Estude hoje e a primeira célula acende.'
          : `${days} ${days === 1 ? 'dia' : 'dias'} com estudo nas últimas ${WEEKS} semanas (${Math.round(total / 3_600_000)} h no total).`}
      </p>
      <div className="heatmap-wrap">
        <svg
          className="heatmap"
          viewBox={`0 0 ${width} ${7 * (CELL + GAP) + 18}`}
          role="img"
          aria-label={`Mapa de calor: ${days} dias com estudo nas últimas ${WEEKS} semanas`}
        >
          {months.map((m) => (
            <text key={m.col} x={m.col * (CELL + GAP)} y={10} fontSize="10" fill="currentColor" opacity="0.6">
              {m.label}
            </text>
          ))}
          {cells
            .filter((c) => !c.future)
            .map((c) => (
              <rect
                key={c.key}
                className={`heat-${heatLevel(c.ms)}`}
                x={c.col * (CELL + GAP)}
                y={18 + c.row * (CELL + GAP)}
                width={CELL}
                height={CELL}
                rx={4}
              >
                <title>{`${c.key.split('-').reverse().join('/')}: ${Math.round(c.ms / 60_000)} min`}</title>
              </rect>
            ))}
        </svg>
      </div>
      <div className="heat-legend" aria-hidden="true">
        menos
        {[0, 1, 2, 3, 4].map((l) => (
          <i key={l} className={`heat-${l}`} />
        ))}
        mais
      </div>
    </section>
  );
}
