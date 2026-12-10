import { useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link } from 'react-router';
import { catStageFor, levelFor } from '@cortex/shared';
import { Award, Camera, Flame, Pencil, Timer, Trash2 } from 'lucide-react';
import { authUserResponseSchema } from '@cortex/shared';
import { apiFetch } from '../api/client';
import { getProfileStats, imageUrl, removeImage } from '../api/profile';
import { updateProfile } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { ActivityHeatmap } from '../components/ActivityHeatmap';
import { Avatar } from '../components/Avatar';
import { ImageCropDialog } from '../components/ImageCropDialog';
import { Mascot } from '../components/Mascot';
import { Loading } from '../components/Loading';
import { errorText, useLoad } from '../hooks/useLoad';
import { formatMinutes } from '../lib/calendar';
import { ACCEPTED_IMAGES } from '../lib/imageCrop';
import type { ImageKind } from '../lib/imageCrop';
import { authErrorText } from '../lib/authForm';

const since = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const TIER = { bronze: 'bronze', silver: 'silver', gold: 'gold' } as const;

function LevelCard({ xp }: { xp: number }) {
  const l = levelFor(xp);
  return (
    <section className="level-card" aria-label="Nível">
      <Link to="/collection" aria-label={`Gato ${catStageFor(l.level).name}: abrir a coleção`}>
        <Mascot size={72} stage={catStageFor(l.level).id} />
      </Link>
      <div className="level-badge" aria-hidden="true">
        {l.level}
      </div>
      <div className="level-body">
        <strong>
          Nível {l.level} · {l.title}
        </strong>
        <div className="xp-bar" role="progressbar" aria-label="Progresso para o próximo nível" aria-valuenow={l.pct} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${l.pct}%` }} />
        </div>
        <span className="muted">
          {l.xpInLevel} / {l.xpForNext} XP para o nível {l.level + 1} · {xp} XP no total
        </span>
      </div>
    </section>
  );
}

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const stats = useLoad((s) => getProfileStats(s), []);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.displayName ?? '');
  const [headline, setHeadline] = useState(user?.headline ?? '');
  const [msg, setMsg] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ kind: ImageKind; file: File } | null>(null);
  const pickKind = useRef<ImageKind>('avatar');
  const fileInput = useRef<HTMLInputElement>(null);

  if (!user) return null;

  function choose(kind: ImageKind) {
    pickKind.current = kind;
    fileInput.current?.click();
  }

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) setPicked({ kind: pickKind.current, file });
  }

  // Depois de trocar uma imagem, relê a conta (as versões mudaram).
  async function refreshUser() {
    const data = await apiFetch<unknown>('/api/v1/auth/me');
    setUser(authUserResponseSchema.parse(data).user);
  }

  async function onRemove(kind: ImageKind) {
    setMsg(null);
    try {
      await removeImage(kind);
      await refreshUser();
    } catch (err) {
      setMsg(authErrorText(err, 'Não foi possível remover a imagem.'));
    }
  }

  async function saveText(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      setUser(await updateProfile({ displayName: name.trim(), headline: headline.trim() || null }));
      setEditing(false);
    } catch (err) {
      setMsg(authErrorText(err, 'Não foi possível salvar o perfil.'));
    }
  }

  const s = stats.data;
  const accuracy = s && s.attempts > 0 ? Math.round((s.correctAttempts / s.attempts) * 100) : null;
  const banner = user.bannerVersion > 0 ? `url('${imageUrl('banner', user.bannerVersion)}')` : undefined;

  return (
    <div className="profile page-wide">
      <input ref={fileInput} type="file" accept={ACCEPTED_IMAGES} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onFile} />

      <div className="profile-banner" style={banner ? { backgroundImage: banner } : undefined}>
        <div className="profile-banner-actions">
          <button type="button" onClick={() => choose('banner')}>
            <Camera size={16} strokeWidth={1.75} aria-hidden="true" /> {user.bannerVersion > 0 ? 'Trocar banner' : 'Adicionar banner'}
          </button>
          {user.bannerVersion > 0 && (
            <button type="button" aria-label="Remover banner" onClick={() => void onRemove('banner')}>
              <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="profile-head">
        <div className="profile-avatar">
          <Avatar displayName={user.displayName} avatarVersion={user.avatarVersion} size={176} />
          <button type="button" className="profile-avatar-btn" aria-label="Trocar foto de perfil" onClick={() => choose('avatar')}>
            <Camera size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {editing ? (
          <form className="profile-edit stack" onSubmit={(e) => void saveText(e)}>
            <label htmlFor="pf-name">Nome</label>
            <input id="pf-name" value={name} maxLength={80} required onChange={(e) => setName(e.target.value)} />
            <label htmlFor="pf-headline">Frase do perfil</label>
            <input
              id="pf-headline"
              value={headline}
              maxLength={120}
              placeholder="Ex.: Estudando para a AWS Cloud Practitioner"
              onChange={(e) => setHeadline(e.target.value)}
            />
            <div className="actions">
              <button type="submit" className="primary" disabled={!name.trim()}>
                Salvar
              </button>
              <button type="button" onClick={() => setEditing(false)}>
                Cancelar
              </button>
            </div>
          </form>
        ) : (
          <div className="profile-id">
            <h1>{user.displayName}</h1>
            <p className="profile-headline">{user.headline ?? 'Adicione uma frase ao seu perfil.'}</p>
            <p className="muted">
              {user.email}
              {s && <> · no Cortexo desde {since.format(new Date(s.memberSince))}</>}
            </p>
          </div>
        )}

        {!editing && (
          <div className="profile-actions">
            <button
              type="button"
              onClick={() => {
                setName(user.displayName);
                setHeadline(user.headline ?? '');
                setEditing(true);
              }}
            >
              <Pencil size={16} strokeWidth={1.75} aria-hidden="true" /> Editar perfil
            </button>
            {user.avatarVersion > 0 && (
              <button type="button" onClick={() => void onRemove('avatar')}>
                Remover foto
              </button>
            )}
          </div>
        )}
      </div>

      {msg && (
        <p className="error" role="alert">
          {msg}
        </p>
      )}

      {stats.loading && !s && <Loading rows={2} />}
      {stats.error !== null && (
        <p className="error" role="alert">
          {errorText(stats.error)}
        </p>
      )}

      {s && (
        <>
          <LevelCard xp={s.xp} />
          <dl className="profile-stats">
            <div>
              <dt>
                <Timer size={16} aria-hidden="true" /> Tempo de estudo
              </dt>
              <dd>{formatMinutes(Math.round(s.studyMs / 60_000))}</dd>
            </div>
            <div>
              <dt>
                <Flame size={16} aria-hidden="true" /> Maior sequência
              </dt>
              <dd>
                {s.bestStreak} {s.bestStreak === 1 ? 'dia' : 'dias'}
              </dd>
            </div>
            <div>
              <dt>Cards revisados</dt>
              <dd>{s.reviews.toLocaleString('pt-BR')}</dd>
            </div>
            <div>
              <dt>Questões respondidas</dt>
              <dd>
                {s.attempts.toLocaleString('pt-BR')}
                {accuracy !== null && <span className="muted"> · {accuracy}%</span>}
              </dd>
            </div>
            <div>
              <dt>Simulados feitos</dt>
              <dd>{s.examsFinished}</dd>
            </div>
            <div>
              <dt>
                <Award size={16} aria-hidden="true" /> Conquistas
              </dt>
              <dd>
                {s.achievementsUnlocked} <span className="muted">de {s.achievementsTotal}</span>
              </dd>
            </div>
          </dl>

          <section className="stack" aria-labelledby="medals-title">
            <h2 id="medals-title">Medalhas recentes</h2>
            {s.recent.length === 0 ? (
              <p className="muted">
                Suas conquistas aparecem aqui. <Link to="/achievements">Ver todas</Link>
              </p>
            ) : (
              <ul className="medals">
                {s.recent.map((m) => (
                  <li key={m.code} data-tier={TIER[m.tier]}>
                    <Award size={20} strokeWidth={1.75} aria-hidden="true" />
                    {m.title}
                  </li>
                ))}
              </ul>
            )}
            <Link to="/achievements">Ver todas as conquistas</Link>
          </section>
        </>
      )}

      <ActivityHeatmap />

      {picked && (
        <ImageCropDialog
          kind={picked.kind}
          file={picked.file}
          onClose={() => setPicked(null)}
          onDone={() => void refreshUser()}
        />
      )}
    </div>
  );
}
