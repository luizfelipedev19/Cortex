import { Suspense, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Avatar } from './Avatar';
import { TermsGate } from './TermsGate';
import { InstallApp } from './InstallApp';
import { LogoMark } from './Logo';
import { EngagementLayer } from './EngagementLayer';
import { VerifyEmailBanner } from './VerifyEmailBanner';
import {
  ArrowLeft,
  CalendarDays,
  Brain,
  ChartNoAxesColumn,
  Cat,
  CircleQuestionMark,
  Compass,
  Dumbbell,
  Hourglass,
  House,
  Layers,
  LogOut,
  Menu,
  Play,
  Moon,
  NotebookText,
  Route,
  Search,
  Settings,
  Sun,
  Timer,
  Users,
  ListChecks,
  Lock,
  Trophy,
  X,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { useAiConfigured } from '../hooks/useAiConfigured';
import { isFieldTarget } from '../pages/reviewKeys';
import { useTheme } from '../theme';
import { Loading } from './Loading';
import { Tour } from './Tour';

const ICON = { size: 20, strokeWidth: 1.75, 'aria-hidden': true } as const;

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
  /** Outros prefixos que também deixam o item ativo (ex.: /notes dentro de Notas). */
  alsoActive?: string[];
  /** Recurso que precisa de credencial de IA: mostra um cadeado enquanto ela não existe. */
  ai?: boolean;
}

const GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Hoje',
    items: [
      { to: '/', label: 'Início', icon: <House {...ICON} />, end: true },
      { to: '/session', label: 'Sessão de hoje', icon: <Play {...ICON} /> },
    ],
  },
  {
    title: 'Planejar',
    items: [
      { to: '/metodo', label: 'Montar meu método', icon: <ListChecks {...ICON} /> },
      { to: '/roadmap', label: 'Roadmap com IA', icon: <Compass {...ICON} />, ai: true },
      { to: '/tracks', label: 'Trilhas de estudo', icon: <Route {...ICON} /> },
      { to: '/plan', label: 'Cronograma diário', icon: <CalendarDays {...ICON} /> },
    ],
  },
  {
    title: 'Praticar',
    items: [
      { to: '/review', label: 'Revisão de cards', icon: <Brain {...ICON} /> },
      { to: '/exercises', label: 'Exercícios', icon: <Dumbbell {...ICON} /> },
      { to: '/exams', label: 'Simulados', icon: <Timer {...ICON} /> },
    ],
  },
  {
    title: 'Biblioteca',
    items: [
      { to: '/docs', label: 'Notas e documentos', icon: <NotebookText {...ICON} />, alsoActive: ['/notes'] },
      { to: '/cards', label: 'Meus flashcards', icon: <Layers {...ICON} /> },
      { to: '/questions', label: 'Banco de questões', icon: <CircleQuestionMark {...ICON} /> },
    ],
  },
  {
    title: 'Acompanhar',
    items: [
      { to: '/progress', label: 'Meu progresso', icon: <ChartNoAxesColumn {...ICON} /> },
      { to: '/achievements', label: 'Conquistas e nível', icon: <Trophy {...ICON} /> },
      { to: '/collection', label: 'Coleção do gato', icon: <Cat {...ICON} /> },
      { to: '/friends', label: 'Amigos e ranking', icon: <Users {...ICON} /> },
      { to: '/study', label: 'Tempo de estudo', icon: <Hourglass {...ICON} /> },
    ],
  },
];

// Telas de concentração: sem barra lateral, só o conteúdo e uma barra mínima.
const FOCUS_ROUTES: { test: RegExp; title: string; exit: string }[] = [
  { test: /^\/review\/?$/, title: 'Revisão de cards', exit: '/' },
  { test: /^\/questions\/[^/]+\/practice\/?$/, title: 'Prática de questão', exit: '/questions' },
  { test: /^\/exams\/(?!(new|ai)\/?$)[^/]+\/?$/, title: 'Simulado', exit: '/exams' },
];

const FOCUSABLE =
  'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])';

export function Layout() {
  const { logout, user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { theme, toggle } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const aiConfigured = useAiConfigured();
  const sidebarRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const focus = FOCUS_ROUTES.find((r) => r.test.test(pathname));

  // A gaveta fecha ao navegar.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setMenuOpen(false);
  }

  // Atalho global "/" foca a busca, exceto quando se está digitando.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || isFieldTarget(e.target)) return;
      e.preventDefault();
      goSearch();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Gaveta aberta: Esc fecha, Tab circula só dentro dela e o foco volta ao botão de menu.
  useEffect(() => {
    if (!menuOpen) return;
    const first = sidebarRef.current?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    const trigger = menuButtonRef.current;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        return;
      }
      if (e.key !== 'Tab') return;
      const nodes = sidebarRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (!nodes || nodes.length === 0) return;
      const firstEl = nodes[0]!;
      const lastEl = nodes[nodes.length - 1]!;
      if (e.shiftKey && document.activeElement === firstEl) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault();
        firstEl.focus();
      } else if (!sidebarRef.current?.contains(document.activeElement)) {
        e.preventDefault();
        firstEl.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      trigger?.focus();
    };
  }, [menuOpen]);

  function goSearch() {
    setMenuOpen(false);
    const input = document.getElementById('search-q');
    if (input) input.focus();
    else void navigate('/search');
  }

  async function onLogout() {
    await logout().catch(() => undefined);
    void navigate('/login', { replace: true });
  }

  return (
    <div
      className="shell"
      data-focus={focus ? 'true' : 'false'}
      data-menu={menuOpen ? 'open' : 'closed'}
    >
      <a className="skip-link" href="#conteudo">
        Pular para o conteúdo
      </a>

      <header className="mobile-bar">
        <button
          type="button"
          ref={menuButtonRef}
          className="icon-btn"
          aria-label="Abrir menu"
          aria-expanded={menuOpen}
          aria-controls="barra-lateral"
          onClick={() => setMenuOpen(true)}
        >
          <Menu {...ICON} />
        </button>
        <span className="brand">
          <LogoMark className="brand-mark" size={26} />
          <span className="brand-name">Cortexo</span>
        </span>
      </header>

      <div className="scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />

      <aside
        id="barra-lateral"
        className="sidebar"
        ref={sidebarRef}
        aria-label="Barra lateral"
        {...(focus ? { inert: true } : {})}
      >
        <div className="sidebar-top">
          <Link to="/" className="brand" aria-label="Cortexo, ir para o início">
            <LogoMark className="brand-mark" size={28} />
            <span className="brand-name">Cortexo</span>
          </Link>
          <button
            type="button"
            className="icon-btn sidebar-close"
            aria-label="Fechar menu"
            onClick={() => setMenuOpen(false)}
          >
            <X {...ICON} />
          </button>
        </div>

        <button type="button" className="side-search" onClick={goSearch} data-label="Buscar">
          <Search {...ICON} />
          <span className="side-label">Buscar</span>
          <kbd aria-hidden="true">/</kbd>
        </button>

        <nav aria-label="Principal" className="side-nav">
          {GROUPS.map((g) => (
            <div key={g.title} className="side-group">
              <h2 className="side-heading">{g.title}</h2>
              <ul>
                {g.items.map((l) => (
                  <li key={l.to}>
                    <NavLink
                      to={l.to}
                      end={l.end}
                      data-label={l.label}
                      className={({ isActive }) =>
                        isActive || l.alsoActive?.some((p) => pathname.startsWith(p)) ? 'active' : undefined
                      }
                    >
                      {l.icon}
                      <span className="side-label">{l.label}</span>
                      {l.ai && aiConfigured === false && <Lock size={13} strokeWidth={2} className="side-lock" aria-label="Bloqueado: precisa de credencial de IA" />}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="side-foot">
          {user && (
            <NavLink to="/profile" data-label="Meu perfil" className="side-item side-user">
              <Avatar displayName={user.displayName} avatarVersion={user.avatarVersion} size={28} />
              <span className="side-label side-user-name">{user.displayName}</span>
            </NavLink>
          )}
          <NavLink to="/settings" data-label="Configurações" className="side-item">
            <Settings {...ICON} />
            <span className="side-label">Configurações</span>
          </NavLink>
          <InstallApp />
          <button type="button" className="side-item" onClick={toggle} data-label="Alternar tema">
            {theme === 'dark' ? <Sun {...ICON} /> : <Moon {...ICON} />}
            <span className="side-label">{theme === 'dark' ? 'Tema claro' : 'Tema escuro'}</span>
          </button>
          <button
            type="button"
            className="side-item"
            onClick={() => void onLogout()}
            data-label="Sair"
          >
            <LogOut {...ICON} />
            <span className="side-label">Sair</span>
          </button>
        </div>
      </aside>

      <div className="shell-main">
        {focus && (
          <div className="focus-bar">
            <Link to={focus.exit} className="button ghost sm">
              <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
              Sair do modo foco
            </Link>
            <span className="focus-title">{focus.title}</span>
            <span className="focus-slot" id="focus-slot" />
          </div>
        )}
        <main id="conteudo" className="content" tabIndex={-1}>
          <TermsGate />
          <Tour onMenu={setMenuOpen} />
          {!focus && <VerifyEmailBanner />}
          {!focus && <EngagementLayer />}
          <div key={pathname} className="route">
            <Suspense fallback={<Loading />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>

      <nav className="tabbar" aria-label="Navegação principal">
        <NavLink to="/" end>
          <House {...ICON} />
          Início
        </NavLink>
        <NavLink to="/session">
          <Play {...ICON} />
          Estudar
        </NavLink>
        <NavLink to="/review">
          <Brain {...ICON} />
          Revisar
        </NavLink>
        <NavLink to="/plan">
          <CalendarDays {...ICON} />
          Plano
        </NavLink>
        <button type="button" aria-label="Abrir menu completo" onClick={() => setMenuOpen(true)}>
          <Menu {...ICON} />
          Menu
        </button>
      </nav>
    </div>
  );
}
