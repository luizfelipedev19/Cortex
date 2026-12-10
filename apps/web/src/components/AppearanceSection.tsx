import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  ACCENTS,
  DEFAULTS,
  OPTIONS,
  PRESETS,
  applyAppearance,
  applyMode,
  hexToHueSat,
  hueSatToHex,
  loadAppearance,
  loadMode,
  saveAppearance,
} from '../lib/appearance';
import type { Appearance, ThemeMode } from '../lib/appearance';

type ChoiceKey = Exclude<keyof typeof OPTIONS, never>;

function Choice<K extends ChoiceKey>({
  label,
  field,
  value,
  onPick,
}: {
  label: string;
  field: K;
  value: string;
  onPick: (field: K, v: Appearance[K]) => void;
}) {
  const entries = Object.entries(OPTIONS[field]) as [Appearance[K], string][];
  return (
    <fieldset className="choice-row">
      <legend>{label}</legend>
      {entries.map(([id, text]) => (
        <button key={String(id)} type="button" role="radio" aria-checked={value === id} className="choice" onClick={() => onPick(field, id)}>
          {text}
        </button>
      ))}
    </fieldset>
  );
}

const MODES: [ThemeMode, string][] = [
  ['auto', 'Automático'],
  ['light', 'Claro'],
  ['dark', 'Escuro'],
];

/** Aparência: tudo é aplicado na hora e guardado neste navegador. */
export function AppearanceSection() {
  const [a, setA] = useState<Appearance>(loadAppearance);
  const [mode, setMode] = useState<ThemeMode>(loadMode);

  function commit(next: Appearance) {
    setA(next);
    applyAppearance(next);
    saveAppearance(next);
  }
  function pick<K extends keyof Appearance>(field: K, value: Appearance[K]) {
    commit({ ...a, [field]: value });
  }
  function pickMode(m: ThemeMode) {
    setMode(m);
    applyMode(m);
  }
  function applyPreset(id: string) {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    const accent = ACCENTS.find((x) => x.id === (p.look.accent ?? DEFAULTS.accent));
    commit({ ...DEFAULTS, ...p.look, ...(accent ? { hue: accent.hue, sat: accent.sat } : {}) });
    pickMode(p.mode);
  }
  function reset() {
    commit({ ...DEFAULTS });
    pickMode('auto');
  }

  const customHex = hueSatToHex(a.hue, a.sat);

  return (
    <div className="settings-form">
      <section className="panel settings-card">
        <h2>Temas prontos</h2>
        <p className="muted">Um clique troca tudo. Depois você pode ajustar cada detalhe abaixo.</p>
        <div className="preset-grid">
          {PRESETS.map((p) => (
            <button key={p.id} type="button" className="preset" onClick={() => applyPreset(p.id)}>
              <strong>{p.label}</strong>
              <small className="muted">{p.hint}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="panel settings-card">
        <h2>Cores</h2>
        <fieldset className="choice-row">
          <legend>Modo</legend>
          {MODES.map(([id, text]) => (
            <button key={id} type="button" role="radio" aria-checked={mode === id} className="choice" onClick={() => pickMode(id)}>
              {text}
            </button>
          ))}
        </fieldset>
        <fieldset className="choice-row">
          <legend>Cor do tema</legend>
          {ACCENTS.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={a.accent === c.id}
              aria-label={c.label}
              title={c.label}
              className="swatch swatch-lg"
              style={{ background: hueSatToHex(c.hue, c.sat) }}
              onClick={() => commit({ ...a, accent: c.id, hue: c.hue, sat: c.sat })}
            />
          ))}
          <label className="swatch-custom" title="Cor personalizada">
            <span className="sr-only">Cor personalizada</span>
            <input
              type="color"
              value={customHex}
              onChange={(e) => {
                const hs = hexToHueSat(e.target.value);
                if (hs) commit({ ...a, accent: 'custom', ...hs });
              }}
            />
          </label>
        </fieldset>
        <Choice label="Barra lateral" field="side" value={a.side} onPick={pick} />
      </section>

      <section className="panel settings-card">
        <h2>Texto</h2>
        <Choice label="Fonte do texto" field="font" value={a.font} onPick={pick} />
        <Choice label="Fonte dos títulos" field="heading" value={a.heading} onPick={pick} />
        <div className="field-block">
          <label htmlFor="ap-size">Tamanho do texto: {a.size}%</label>
          <input id="ap-size" type="range" min={85} max={130} step={5} value={a.size} onChange={(e) => pick('size', Number(e.target.value))} />
        </div>
      </section>

      <section className="panel settings-card">
        <h2>Botões e cartões</h2>
        <Choice label="Estilo dos botões" field="btn" value={a.btn} onPick={pick} />
        <Choice label="Cantos dos botões" field="btnRadius" value={a.btnRadius} onPick={pick} />
        <Choice label="Estilo dos cartões" field="cards" value={a.cards} onPick={pick} />
        <Choice label="Cantos dos cartões" field="cardRadius" value={a.cardRadius} onPick={pick} />
        <Choice label="Densidade" field="density" value={a.density} onPick={pick} />
      </section>

      <section className="panel settings-card">
        <h2>Fundo e efeitos</h2>
        <Choice label="Plano de fundo" field="bg" value={a.bg} onPick={pick} />
        <Choice label="Animações" field="motion" value={a.motion} onPick={pick} />
        <label className="check">
          <input type="checkbox" checked={a.hoverLift} onChange={(e) => pick('hoverLift', e.target.checked)} />
          Cartões que “levantam” ao passar o mouse
        </label>
        <label className="check">
          <input type="checkbox" checked={a.confetti} onChange={(e) => pick('confetti', e.target.checked)} />
          Confete nas comemorações (conquistas, missões e níveis)
        </label>
      </section>

      <section className="panel settings-card">
        <h2>Efeitos de anime</h2>
        <p className="muted">
          Para um clima de anime, combine com <strong>Quadro de mangá</strong>, <strong>Impacto (mangá)</strong> nos títulos e os fundos{' '}
          <strong>Retícula</strong> ou <strong>Linhas de velocidade</strong>.
        </p>
        <label className="check">
          <input type="checkbox" checked={a.impact} onChange={(e) => pick('impact', e.target.checked)} />
          Explosão de impacto com onomatopeia ao clicar nos botões principais (ドン!, バン!, やった!)
        </label>
        <label className="check">
          <input type="checkbox" checked={a.sparkle} onChange={(e) => pick('sparkle', e.target.checked)} />
          Brilhos ✦ nos botões principais ao passar o mouse
        </label>
        <label className="check">
          <input type="checkbox" checked={a.petals} onChange={(e) => pick('petals', e.target.checked)} />
          Pétalas de sakura caindo pela tela
        </label>
      </section>

      <div className="settings-save">
        <button type="button" onClick={reset}>
          <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" /> Restaurar o visual padrão
        </button>
      </div>
      <p className="muted">Essas escolhas ficam salvas neste navegador; em outro aparelho, escolha de novo.</p>
    </div>
  );
}
