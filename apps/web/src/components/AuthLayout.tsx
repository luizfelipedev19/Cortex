import type { ReactNode } from 'react';
import { BarChart3, BookOpen, Zap } from 'lucide-react';
import { LoginScene } from './LoginScene';

/** Marca: dois losangos concêntricos com um ponto no centro. */
function LogoMark() {
  return (
    <svg className="auth-logo" viewBox="0 0 48 48" fill="none" aria-hidden="true" focusable="false">
      <path d="M24 3 45 24 24 45 3 24Z" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
      <path d="M24 13 35 24 24 35 13 24Z" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
      <circle cx="24" cy="24" r="3" fill="currentColor" />
    </svg>
  );
}

/** Moldura das telas de entrada (login e cadastro): painel de marca à esquerda, cartão à direita. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth">
      <aside className="auth-hero">
        <LoginScene />
        <div className="auth-brand">
          <LogoMark />
          <span>
            Cortex
            <small>Seus estudos, em foco.</small>
          </span>
        </div>
        <div className="auth-pitch">
          <p className="auth-headline">
            Estude com foco.
            <span className="auth-accent">Revise na hora certa.</span>
          </p>
          <p className="auth-lead">
            Anotações, flashcards e questões em um só lugar para potencializar seu aprendizado.
          </p>
          <ul className="auth-points">
            <li>
              <BookOpen size={22} strokeWidth={1.75} aria-hidden="true" />
              Organize seus estudos
            </li>
            <li>
              <Zap size={22} strokeWidth={1.75} aria-hidden="true" />
              Revise o que importa
            </li>
            <li>
              <BarChart3 size={22} strokeWidth={1.75} aria-hidden="true" />
              Acompanhe seu progresso
            </li>
          </ul>
        </div>
      </aside>
      <section className="auth-panel">{children}</section>
    </main>
  );
}
