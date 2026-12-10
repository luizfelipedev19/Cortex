import { useState } from 'react';
import type { FormEvent } from 'react';
import { Check, Copy, RefreshCw, Trophy, UserMinus, UserPlus, X } from 'lucide-react';
import { ApiError } from '../api/client';
import { acceptFriendRequest, getFriends, regenerateFriendCode, removeFriend, sendFriendRequest, setFriendVisibility } from '../api/friends';
import { catStageFor, levelFor } from '@cortex/shared';
import { EmptyState } from '../components/EmptyState';
import { Mascot } from '../components/Mascot';
import { Loading } from '../components/Loading';
import { errorText, useLoad } from '../hooks/useLoad';
import { RANK_LABEL, describeEntry, rankEntries } from '../lib/ranking';
import type { RankKey } from '../lib/ranking';

const MESSAGES: Record<string, string> = {
  friend_code_invalid: 'Não encontramos esse código. Confira com a pessoa (são 8 letras e números).',
  friend_self: 'Esse é o seu próprio código.',
  already_friends: 'Vocês já são amigos.',
  request_exists: 'Você já enviou um pedido para essa pessoa.',
  friend_limit: 'Você atingiu o limite de 30 amigos.',
  too_many_requests: 'Você tem pedidos demais pendentes. Espere alguns serem aceitos.',
};
const textFor = (err: unknown) => (err instanceof ApiError && MESSAGES[err.error]) || (err instanceof ApiError && err.status === 429 ? 'Muitas tentativas. Aguarde um minuto.' : errorText(err));
const MEDAL = ['🥇', '🥈', '🥉'];

/** Amigos e ranking: só números gerais; o conteúdo de cada pessoa continua privado. */
export function FriendsPage() {
  const { data, error, loading, reload } = useLoad((s) => getFriends(s), []);
  const [rank, setRank] = useState<RankKey>('xp');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  async function act(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg({ kind: 'ok', text: ok });
      reload();
    } catch (err) {
      setMsg({ kind: 'error', text: textFor(err) });
    } finally {
      setBusy(false);
    }
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    await act(async () => {
      await sendFriendRequest(code.trim());
      setCode('');
    }, 'Pedido enviado! Quando a pessoa aceitar, ela aparece no ranking.');
  }

  async function copy() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setMsg({ kind: 'error', text: 'Não foi possível copiar. Selecione o código e copie à mão.' });
    }
  }

  if (loading && !data) return <Loading />;
  if (error !== null || !data) {
    return (
      <p className="error" role="alert">
        {errorText(error)}
      </p>
    );
  }

  const ranked = rankEntries(data.friends, rank);
  const hasFriends = data.friends.some((f) => !f.isMe);

  return (
    <div className="page stack">
      <h1>Amigos e ranking</h1>
      <p className="muted">Estudem juntos e se motivem. Seus amigos veem só números gerais (XP, sequência e estudo da semana). Notas, cards e questões continuam só seus.</p>

      <div className="settings-grid">
        <section className="panel settings-card" aria-labelledby="my-code">
          <h2 id="my-code">Seu código</h2>
          <p className="friend-code" aria-live="polite">
            {data.code}
          </p>
          <div className="actions">
            <button type="button" onClick={() => void copy()}>
              <Copy size={16} aria-hidden="true" /> {copied ? 'Copiado!' : 'Copiar'}
            </button>
            <button type="button" disabled={busy} onClick={() => window.confirm('Gerar um novo código? O antigo deixa de funcionar para novos pedidos.') && void act(regenerateFriendCode, 'Código novo gerado.')}>
              <RefreshCw size={16} aria-hidden="true" /> Gerar outro
            </button>
          </div>
          <label className="check">
            <input type="checkbox" checked={data.visible} disabled={busy} onChange={(e) => void act(() => setFriendVisibility(e.target.checked))} />
            Meus amigos podem ver os meus números
          </label>
        </section>

        <form className="panel settings-card" onSubmit={(e) => void add(e)} aria-labelledby="add-friend">
          <h2 id="add-friend">Adicionar amigo</h2>
          <p className="muted">Peça o código da pessoa e digite aqui.</p>
          <label htmlFor="friend-code" className="sr-only">
            Código do amigo
          </label>
          <input id="friend-code" placeholder="Ex.: K7QM-4D2X" maxLength={20} autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
          <div>
            <button type="submit" className="primary" disabled={busy || code.trim().length < 4}>
              <UserPlus size={16} aria-hidden="true" /> Enviar pedido
            </button>
          </div>
        </form>
      </div>

      {msg && (
        <p className={msg.kind === 'error' ? 'error' : 'success'} role={msg.kind === 'error' ? 'alert' : 'status'}>
          {msg.text}
        </p>
      )}

      {data.incoming.length > 0 && (
        <section className="panel stack" aria-labelledby="incoming">
          <h2 id="incoming">Pedidos recebidos</h2>
          <ul className="friend-list">
            {data.incoming.map((r) => (
              <li key={r.id}>
                <strong>{r.displayName}</strong>
                <span className="friend-actions">
                  <button type="button" className="primary" disabled={busy} onClick={() => void act(() => acceptFriendRequest(r.id), `${r.displayName} agora é seu amigo!`)}>
                    <Check size={16} aria-hidden="true" /> Aceitar
                  </button>
                  <button type="button" disabled={busy} onClick={() => void act(() => removeFriend(r.id))}>
                    <X size={16} aria-hidden="true" /> Recusar
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="stack" aria-labelledby="ranking">
        <h2 id="ranking">
          <Trophy size={20} aria-hidden="true" /> Ranking
        </h2>
        <div className="settings-tabs" role="tablist" aria-label="Critério do ranking">
          {(Object.keys(RANK_LABEL) as RankKey[]).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={rank === k} onClick={() => setRank(k)}>
              {RANK_LABEL[k]}
            </button>
          ))}
        </div>
        {!hasFriends && (
          <EmptyState title="Você ainda não tem amigos aqui" mood="happy">
            Compartilhe o seu código com quem estuda com você, ou digite o código de um amigo acima.
          </EmptyState>
        )}
        {hasFriends && (
          <ol className="rank-list">
            {ranked.map((e) => (
              <li key={e.friendshipId ?? 'me'} className={e.isMe ? 'rank-me' : undefined}>
                <span className="rank-pos" aria-label={e.position ? `${e.position}º lugar` : 'sem posição'}>
                  {e.position ? (MEDAL[e.position - 1] ?? `${e.position}º`) : '–'}
                </span>
                {e.stats && <Mascot size={36} stage={catStageFor(levelFor(e.stats.xp).level).id} />}
                <span className="rank-name">
                  <strong>{e.isMe ? `${e.displayName} (você)` : e.displayName}</strong>
                  <small className="muted">{describeEntry(e, rank)}</small>
                </span>
                {!e.isMe && e.friendshipId && (
                  <button
                    type="button"
                    aria-label={`Desfazer amizade com ${e.displayName}`}
                    title="Desfazer amizade"
                    disabled={busy}
                    onClick={() => window.confirm(`Desfazer a amizade com ${e.displayName}?`) && void act(() => removeFriend(e.friendshipId!))}
                  >
                    <UserMinus size={16} aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      {data.outgoing.length > 0 && (
        <section className="panel stack" aria-labelledby="outgoing">
          <h2 id="outgoing">Pedidos enviados</h2>
          <ul className="friend-list">
            {data.outgoing.map((r) => (
              <li key={r.id}>
                <span>
                  {r.displayName} <small className="muted">aguardando</small>
                </span>
                <button type="button" disabled={busy} onClick={() => void act(() => removeFriend(r.id))}>
                  Cancelar
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
