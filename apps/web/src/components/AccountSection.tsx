import { START_TOUR_EVENT } from './Tour';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { changePassword, deleteAccount, updateProfile } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { authErrorText, passwordHelp } from '../lib/authForm';

type Msg = { kind: 'ok' | 'error'; text: string } | null;

function Feedback({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return msg.kind === 'error' ? (
    <p className="error" role="alert">
      {msg.text}
    </p>
  ) : (
    <p className="success" role="status">
      {msg.text}
    </p>
  );
}

function ProfileForm() {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.displayName ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const emailChanged = email.trim().toLowerCase() !== (user?.email ?? '');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const updated = await updateProfile({
        displayName: name.trim(),
        ...(emailChanged ? { email: email.trim(), currentPassword: password } : {}),
      });
      setUser(updated);
      setPassword('');
      setMsg({ kind: 'ok', text: 'Perfil atualizado.' });
    } catch (err) {
      setMsg({ kind: 'error', text: authErrorText(err, 'Não foi possível salvar o perfil.') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="panel settings-card" onSubmit={(e) => void submit(e)}>
      <h2>Perfil</h2>
      <p className="muted">
        Foto, banner e frase do perfil ficam em <Link to="/profile">Meu perfil</Link>.
      </p>
      <label htmlFor="acc-name">Nome</label>
      <input id="acc-name" value={name} maxLength={80} required onChange={(e) => setName(e.target.value)} />
      <label htmlFor="acc-email">E-mail</label>
      <input
        id="acc-email"
        type="email"
        value={email}
        maxLength={254}
        required
        autoComplete="email"
        onChange={(e) => setEmail(e.target.value)}
      />
      {emailChanged && (
        <>
          <label htmlFor="acc-email-pw">Senha atual (necessária para trocar o e-mail)</label>
          <input
            id="acc-email-pw"
            type="password"
            value={password}
            autoComplete="current-password"
            required
            onChange={(e) => setPassword(e.target.value)}
          />
        </>
      )}
      <Feedback msg={msg} />
      <div className="actions">
        <button type="submit" className="primary" disabled={busy || !name.trim()}>
          {busy ? 'Salvando…' : 'Salvar perfil'}
        </button>
      </div>
    </form>
  );
}

function PasswordForm() {
  const { user } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const help = passwordHelp(next, user?.email ?? '');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (help) return;
    setBusy(true);
    setMsg(null);
    try {
      await changePassword({ currentPassword: current, newPassword: next });
      setCurrent('');
      setNext('');
      setMsg({ kind: 'ok', text: 'Senha alterada. As outras sessões abertas foram encerradas.' });
    } catch (err) {
      setMsg({ kind: 'error', text: authErrorText(err, 'Não foi possível alterar a senha.') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="panel settings-card" onSubmit={(e) => void submit(e)}>
      <h2>Alterar senha</h2>
      <label htmlFor="pw-current">Senha atual</label>
      <input
        id="pw-current"
        type="password"
        value={current}
        autoComplete="current-password"
        required
        onChange={(e) => setCurrent(e.target.value)}
      />
      <label htmlFor="pw-next">Nova senha</label>
      <input
        id="pw-next"
        type="password"
        value={next}
        autoComplete="new-password"
        required
        maxLength={128}
        aria-describedby="pw-next-help"
        onChange={(e) => setNext(e.target.value)}
      />
      <p id="pw-next-help" className={help ? 'field-help field-help-bad' : 'field-help'}>
        {help ?? 'Mínimo de 10 caracteres. Uma frase longa é uma boa senha.'}
      </p>
      <Feedback msg={msg} />
      <div className="actions">
        <button type="submit" className="primary" disabled={busy || !current || !next || help !== null}>
          {busy ? 'Alterando…' : 'Alterar senha'}
        </button>
      </div>
    </form>
  );
}

function DeleteForm() {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await deleteAccount(password);
      setUser(null);
      void navigate('/login', { replace: true });
    } catch (err) {
      setMsg({ kind: 'error', text: authErrorText(err, 'Não foi possível excluir a conta.') });
      setBusy(false);
    }
  }

  return (
    <form className="panel settings-card danger-zone" onSubmit={(e) => void submit(e)}>
      <h2>Excluir conta</h2>
      <p className="muted">
        Apaga a sua conta e todo o conteúdo dela (notas, cards, questões, simulados, cronograma e histórico). Não há como
        desfazer.
      </p>
      <label htmlFor="del-pw">Confirme com a sua senha</label>
      <input
        id="del-pw"
        type="password"
        value={password}
        autoComplete="current-password"
        required
        onChange={(e) => setPassword(e.target.value)}
      />
      <label className="check">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        Entendo que isso apaga tudo e é definitivo.
      </label>
      <Feedback msg={msg} />
      <div className="actions">
        <button type="submit" className="danger" disabled={busy || !password || !confirmed}>
          {busy ? 'Excluindo…' : 'Excluir minha conta'}
        </button>
      </div>
    </form>
  );
}

/** Perfil, senha e exclusão da conta (em Configurações). */
function PrivacyRights() {
  return (
    <section className="panel settings-card">
      <h2>Privacidade e seus direitos (LGPD)</h2>
      <p className="muted">
        Você controla os seus dados: pode baixar uma cópia (abaixo), corrigir o perfil, excluir a conta, remover a chave de IA em IA e ocultar
        seus números dos amigos em Amigos e ranking. Para outros pedidos, fale com o encarregado pelo contato da política.
      </p>
      <div className="actions">
        <Link className="button" to="/privacidade">
          Política de Privacidade
        </Link>
        <Link className="button" to="/termos">
          Termos de Uso
        </Link>
      </div>
    </section>
  );
}

function ExportData() {
  return (
    <section className="panel settings-card">
      <h2>Meus dados</h2>
      <p className="muted">
        Baixe uma cópia de tudo o que você criou (notas, cards, questões, trilhas, cronograma e tempo de estudo) em um arquivo
        JSON. Não inclui senha, chave de IA nem imagens.
      </p>
      <div>
        <a className="button" href="/api/v1/account/export" download>
          Baixar meus dados
        </a>
      </div>
    </section>
  );
}

function TourRestart() {
  return (
    <section className="panel stack" aria-labelledby="tour-restart">
      <h2 id="tour-restart">Tour da plataforma</h2>
      <p className="muted">Quer rever, passo a passo, o que é cada parte do Cortexo?</p>
      <div className="actions">
        <button type="button" onClick={() => window.dispatchEvent(new Event(START_TOUR_EVENT))}>
          Refazer o tour
        </button>
      </div>
    </section>
  );
}

export function AccountSection() {
  return (
    <section className="settings-form" aria-label="Conta">
      <ProfileForm />
      <TourRestart />
      <PasswordForm />
      <PrivacyRights />
      <ExportData />
      <DeleteForm />
    </section>
  );
}
