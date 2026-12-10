import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { Bot, Layers, MessageCircle, Send } from 'lucide-react';
import type { CreateCard } from '@cortex/shared';
import { chatAboutNote, generateCards, getAiSettings } from '../api/ai';
import { createCard } from '../api/cards';
import { useLoad } from '../hooks/useLoad';
import { aiErrorText } from '../lib/aiErrors';
import { Thinking } from './Thinking';
import { LazyMarkdown } from './MarkdownLazy';

type Draft = CreateCard & { _on: boolean; _show: boolean };
type Msg = { role: 'user' | 'assistant'; content: string };

function CardsTab({ noteId, topicId }: { noteId: string; topicId?: string }) {
  const [count, setCount] = useState(8);
  const [cloze, setCloze] = useState(true);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [busy, setBusy] = useState<'gen' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function generate() {
    setBusy('gen');
    setError(null);
    setInfo(null);
    setDrafts([]);
    try {
      const r = await generateCards({ noteId, count, cloze });
      setDrafts(r.drafts.map((d) => ({ ...d, _on: true, _show: false })));
      if (r.dropped > 0) setInfo(`${r.dropped} ${r.dropped === 1 ? 'card veio' : 'cards vieram'} fora do formato e foi descartado.`);
    } catch (err) {
      setError(aiErrorText(err));
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    const chosen = drafts.filter((d) => d._on);
    if (chosen.length === 0) return;
    setBusy('save');
    setError(null);
    try {
      for (const d of chosen) {
        const { _on, _show, ...body } = d;
        void _on;
        void _show;
        await createCard({ ...body, noteId, ...(topicId ? { topicId } : {}) });
      }
      setDrafts([]);
      setInfo(`${chosen.length} ${chosen.length === 1 ? 'card salvo' : 'cards salvos'}. Eles entram na sua fila de revisão.`);
    } catch (err) {
      setError(aiErrorText(err));
    } finally {
      setBusy(null);
    }
  }

  const selected = drafts.filter((d) => d._on).length;
  const patch = (i: number, p: Partial<Draft>) => setDrafts((d) => d.map((x, j) => (j === i ? { ...x, ...p } : x)));

  return (
    <div className="stack">
      <p className="muted">A IA lê esta nota e propõe flashcards. Você escolhe quais salvar.</p>
      <div className="filters">
        <div>
          <label htmlFor="cg-count">Quantidade</label>
          <select id="cg-count" value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[5, 8, 10, 15].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
      </div>
      <label className="check">
        <input type="checkbox" checked={cloze} onChange={(e) => setCloze(e.target.checked)} /> Incluir cards de lacuna (preencher o termo)
      </label>
      <div className="actions">
        <button type="button" className="primary" disabled={busy !== null} onClick={() => void generate()}>
          {busy === 'gen' ? 'Gerando… (pode levar até um minuto)' : 'Gerar cards'}
        </button>
      </div>
      {busy === 'gen' && <Thinking text="Lendo a nota e criando os cards…" />}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {info && (
        <p className="success" role="status">
          {info} <Link to="/cards">Ver meus cards</Link>
        </p>
      )}
      {drafts.length > 0 && (
        <>
          <ul className="q-list">
            {drafts.map((d, i) => (
              <li key={i} className="q-card" style={{ opacity: d._on ? 1 : 0.5 }}>
                <label className="check">
                  <input type="checkbox" checked={d._on} onChange={() => patch(i, { _on: !d._on })} />
                  <strong>{d.type === 'cloze' ? 'Lacuna' : 'Pergunta'}</strong>
                </label>
                <textarea
                  rows={2}
                  aria-label="Frente do card"
                  value={d.frontMd}
                  onChange={(e) => patch(i, { frontMd: e.target.value })}
                />
                {d.type !== 'cloze' && (
                  <textarea rows={2} aria-label="Verso do card" value={d.backMd} onChange={(e) => patch(i, { backMd: e.target.value })} />
                )}
              </li>
            ))}
          </ul>
          <div className="actions">
            <button type="button" className="primary" disabled={busy !== null || selected === 0} onClick={() => void save()}>
              {busy === 'save' ? 'Salvando…' : `Salvar ${selected} ${selected === 1 ? 'card' : 'cards'}`}
            </button>
            <button type="button" disabled={busy !== null} onClick={() => setDrafts([])}>
              Descartar
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function ChatTab({ noteId }: { noteId: string }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  async function send() {
    const content = text.trim();
    if (!content || busy) return;
    const next: Msg[] = [...msgs, { role: 'user', content }];
    setMsgs(next);
    setText('');
    setBusy(true);
    setError(null);
    try {
      // Só as últimas mensagens vão ao servidor: mantém o pedido pequeno e barato.
      const r = await chatAboutNote(noteId, next.slice(-10));
      setMsgs([...next, { role: 'assistant', content: r.reply }]);
      window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
    } catch (err) {
      setError(aiErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <p className="muted">Pergunte qualquer dúvida sobre esta nota. O tutor responde com base no que você escreveu.</p>
      <div className="chat" aria-live="polite">
        {msgs.length === 0 && <p className="muted">Ex.: “Explique com um exemplo”, “Qual a diferença entre X e Y?”, “Faça um resumo em 5 tópicos”.</p>}
        {msgs.map((m, i) => (
          <div key={i} className={`chat-msg chat-${m.role}`}>
            {m.role === 'assistant' ? <LazyMarkdown source={m.content} /> : <p>{m.content}</p>}
          </div>
        ))}
        {busy && <Thinking text="O tutor está pensando…" />}
        <div ref={endRef} />
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <label htmlFor="chat-input" className="sr-only">
          Sua pergunta
        </label>
        <input id="chat-input" value={text} maxLength={2000} placeholder="Escreva sua dúvida" onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="primary" disabled={busy || !text.trim()}>
          <Send size={16} strokeWidth={1.75} aria-hidden="true" /> Enviar
        </button>
      </form>
      {msgs.length > 0 && (
        <div>
          <button type="button" onClick={() => setMsgs([])}>
            Limpar conversa
          </button>
        </div>
      )}
    </div>
  );
}

/** Estudar a nota com IA: gerar flashcards e conversar com um tutor. Precisa da chave de IA da pessoa. */
export function AiNoteTools({ noteId, topicId }: { noteId: string; topicId?: string }) {
  const ai = useLoad((s) => getAiSettings(s), []);
  const [tab, setTab] = useState<'cards' | 'chat' | null>(null);
  if (ai.loading && !ai.data) return null;

  return (
    <section className="panel stack ai-note" aria-labelledby={`ai-note-${noteId}`}>
      <h2 id={`ai-note-${noteId}`}>
        <Bot size={20} strokeWidth={1.75} aria-hidden="true" /> Estudar esta nota com IA
      </h2>
      {!ai.data?.configured ? (
        <>
          <p className="muted">Gere flashcards e tire dúvidas com um tutor usando a sua própria chave de IA (a da NVIDIA é gratuita).</p>
          <div className="actions">
            <Link to="/settings?aba=ia" className="button primary">
              Cadastrar minha chave
            </Link>
          </div>
        </>
      ) : (
        <>
          <div className="settings-tabs" role="tablist" aria-label="Ferramentas de IA">
            <button type="button" role="tab" aria-selected={tab === 'cards'} onClick={() => setTab(tab === 'cards' ? null : 'cards')}>
              <Layers size={18} strokeWidth={1.75} aria-hidden="true" /> Gerar flashcards
            </button>
            <button type="button" role="tab" aria-selected={tab === 'chat'} onClick={() => setTab(tab === 'chat' ? null : 'chat')}>
              <MessageCircle size={18} strokeWidth={1.75} aria-hidden="true" /> Tutor da nota
            </button>
          </div>
          {tab === 'cards' && <CardsTab noteId={noteId} topicId={topicId} />}
          {tab === 'chat' && <ChatTab noteId={noteId} />}
        </>
      )}
    </section>
  );
}
