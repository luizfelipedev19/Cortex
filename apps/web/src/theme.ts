import { useCallback, useState } from 'react';

export type Theme = 'light' | 'dark';

const KEY = 'cortex:theme';

function currentTheme(): Theme {
  const attr = document.documentElement.dataset.theme;
  if (attr === 'light' || attr === 'dark') return attr;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(currentTheme);

  const toggle = useCallback(() => {
    const next: Theme = currentTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // armazenamento indisponível (modo privado): o tema vale só nesta sessão
    }
    setTheme(next);
  }, []);

  return { theme, toggle };
}
