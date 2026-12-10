import { invalidateAiSettings } from '../api/ai';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { authUserResponseSchema } from '@cortex/shared';
import type { LoginBody, PublicUser } from '@cortex/shared';
import { ApiError, apiFetch } from '../api/client';

interface AuthState {
  user: PublicUser | null;
  loading: boolean;
  login: (body: LoginBody) => Promise<void>;
  logout: () => Promise<void>;
  /** Atualiza o usuário em memória (ex.: depois de editar o perfil). */
  setUser: (user: PublicUser | null) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);

  // A configuração de IA fica em cache no navegador: qualquer troca de conta (entrar, sair, sessão expirada) a descarta.
  const userId = user?.id ?? null;
  useEffect(() => {
    invalidateAiSettings();
  }, [userId]);

  useEffect(() => {
    const ctrl = new AbortController();
    apiFetch<unknown>('/api/v1/auth/me', { signal: ctrl.signal })
      .then((data) => setUser(authUserResponseSchema.parse(data).user))
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        // 401 é o caso normal (sem sessão); qualquer outra falha também deixa deslogado.
        if (!(err instanceof ApiError)) console.error(err);
        setUser(null);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, []);

  const login = useCallback(async (body: LoginBody) => {
    const data = await apiFetch<unknown>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    setUser(authUserResponseSchema.parse(data).user);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch<void>('/api/v1/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo(() => ({ user, loading, login, logout, setUser }), [user, loading, login, logout]);
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}
