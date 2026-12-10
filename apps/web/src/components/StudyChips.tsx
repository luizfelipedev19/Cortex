const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const PRESETS = [30, 60, 90, 120];

/** Dias da semana em formato de pílulas, com atalhos. */
export function WeekdayChips({ days, onChange, legend = 'Dias de estudo' }: { days: number[]; onChange: (d: number[]) => void; legend?: string }) {
  return (
    <fieldset className="chip-field">
      <legend>{legend}</legend>
      <div className="chips">
        {WEEKDAYS.map((w, i) => (
          <label key={w} className="chip">
            <input type="checkbox" className="sr-only" checked={days.includes(i)} onChange={(e) => onChange(e.target.checked ? [...days, i] : days.filter((d) => d !== i))} />
            <span>{w}</span>
          </label>
        ))}
      </div>
      <div className="actions">
        <button type="button" className="sm" onClick={() => onChange([1, 2, 3, 4, 5])}>
          Segunda a sexta
        </button>
        <button type="button" className="sm" onClick={() => onChange([0, 1, 2, 3, 4, 5, 6])}>
          Todos os dias
        </button>
      </div>
    </fieldset>
  );
}

/** Minutos por dia: campo numérico com atalhos de valores comuns. */
export function MinutesField({ id, value, onChange }: { id: string; value: number; onChange: (n: number) => void }) {
  return (
    <div className="stack chip-field">
      <label htmlFor={id}>Minutos de estudo por dia</label>
      <div className="chips">
        {PRESETS.map((m) => (
          <button key={m} type="button" className="chip-btn" aria-pressed={value === m} onClick={() => onChange(m)}>
            {m} min
          </button>
        ))}
        <input id={id} className="chip-number" type="number" min={15} max={720} step={15} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      </div>
    </div>
  );
}
