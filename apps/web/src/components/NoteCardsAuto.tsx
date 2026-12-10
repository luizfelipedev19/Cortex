import { useState } from 'react';
import { Link } from 'react-router';
import { Layers } from 'lucide-react';
import { createCard, listCards } from '../api/cards';
import { errorText } from '../hooks/useLoad';
import { extractCards, toCreateCard } from '../lib/noteCards';
import type { CardCandidate } from '../lib/noteCards';

type Draft = CardCandidate & { on: boolean };
const RULE_LABEL = { definition: 'Definição', bold: 'Lacuna', list: 'Lista' } as const;
// Compara só o começo, só com letras e números: o resumo do card (preview) vem sem a formatação do texto original.
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '').slice(0, 30);

/** Cards da nota sem IA: regras simples sobre o texto (definições, termos em negrito e listas). A pessoa revisa antes de salvar. */
export function NoteCardsAuto({ noteId, topicId, bodyMd }: { noteId: string; topicId?: string; bodyMd: string }) {
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  async function find() {
    setBusy(true);
    setMsg(null);
    try {
      // Não sugere de novo o que a nota já virou card.
      const have = new Set((await listCards({ noteId, pageSize: 100 })).items.map((c) => norm(c.preview)));
      const found = extractCards(bodyMd).filter((c) => !have.has(norm(c.frontMd)));
      setDrafts(found.map((c) => ({ ...c, on: true })));
      if (found.length === 0) {
        setMsg({ kind: 'ok', text: 'Não achei nada para sugerir. Dica: escreva definições como "Termo: explicação", destaque termos-chave em **negrito** ou use títulos com listas.' });
      }
    } catch (err) {
      setMsg({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const chosen = (drafts ?? []).filter((d) => d.on);
    if (chosen.length === 0) return;
    setBusy(true);
    setMsg(null);
    try {
      for (const d of chosen) await createCard(toCreateCard(d, noteId, topicId));
      setDrafts(null);
      setMsg({ kind: 'ok', text: `${chosen.length} ${chosen.length === 1 ? 'card salvo' : 'cards salvos'}. Eles entram na sua fila de revisão.` });
    } catch (err) {
      setMsg({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  const patch = (i: number, p: Partial<Draft>) => setDrafts((d) => (d ?? []).map((x, j) => (j === i ? { ...x, ...p } : x)));
  const selected = (drafts ?? []).filter((d) => d.on).length;

  return (
    <section className="panel stack" aria-labelledby={`nca-${noteId}`}>
      <h2 id={`nca-${noteId}`}>
        <Layers size={20} strokeWidth={1.75} aria-hidden="true" /> Criar cards desta nota
      </h2>
      <p className="muted">Sem IA: o Cortexo procura definições (“Termo: explicação”), termos em negrito e listas com título, e você escolhe o que vira card.</p>
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => void find()}>
          {busy && !drafts ? 'Procurando…' : 'Sugerir cards'}
        </button>
      </div>
      {msg && (
        <p className={msg.kind === 'error' ? 'error' : 'success'} role={msg.kind === 'error' ? 'alert' : 'status'}>
          {msg.text} {msg.kind === 'ok' && !drafts && <Link to="/cards">Ver meus cards</Link>}
        </p>
      )}
      {drafts && drafts.length > 0 && (
        <>
          <ul className="q-list">
            {drafts.map((d, i) => (
              <li key={i} className="q-card" style={{ opacity: d.on ? 1 : 0.5 }}>
                <label className="check">
                  <input type="checkbox" checked={d.on} onChange={() => patch(i, { on: !d.on })} />
                  <strong>{RULE_LABEL[d.rule]}</strong>
                </label>
                <textarea rows={2} aria-label="Frente do card" value={d.frontMd} onChange={(e) => patch(i, { frontMd: e.target.value })} />
                {d.type === 'basic' && <textarea rows={2} aria-label="Verso do card" value={d.backMd} onChange={(e) => patch(i, { backMd: e.target.value })} />}
              </li>
            ))}
          </ul>
          <div className="actions">
            <button type="button" className="primary" disabled={busy || selected === 0} onClick={() => void save()}>
              {busy ? 'Salvando…' : `Salvar ${selected} ${selected === 1 ? 'card' : 'cards'}`}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
