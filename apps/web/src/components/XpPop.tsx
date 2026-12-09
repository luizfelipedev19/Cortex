import { useEffect, useState } from 'react';

/** "+N XP" que sobe e some a cada ação; `tick` muda a cada ação para reiniciar a animação. */
export function XpPop({ amount, tick }: { amount: number; tick: number }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (tick === 0) return;
    setShown(true);
    const t = setTimeout(() => setShown(false), 900);
    return () => clearTimeout(t);
  }, [tick]);
  if (!shown) return null;
  return (
    <span key={tick} className="xp-pop" aria-hidden="true">
      +{amount} XP
    </span>
  );
}
