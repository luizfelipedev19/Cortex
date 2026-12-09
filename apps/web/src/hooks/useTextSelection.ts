import { useEffect, useState } from 'react';
import type { RefObject } from 'react';

/** Texto selecionado dentro de `rootRef` ('' quando não há seleção ou ela está fora dele). */
export function useTextSelection(rootRef: RefObject<HTMLElement | null>): string {
  const [selection, setSelection] = useState('');
  useEffect(() => {
    function onChange() {
      const s = window.getSelection();
      const root = rootRef.current;
      if (!s || !root || s.isCollapsed || !s.anchorNode || !root.contains(s.anchorNode)) {
        setSelection('');
        return;
      }
      setSelection(s.toString().trim());
    }
    document.addEventListener('selectionchange', onChange);
    return () => document.removeEventListener('selectionchange', onChange);
  }, [rootRef]);
  return selection;
}
