import type { ComponentType } from 'react';
import { clozeBack, clozeFront } from '@cortex/shared';
import type { CardType } from '@cortex/shared';
import { LazyMarkdown } from './MarkdownLazy';

export interface FaceSource {
  type: CardType;
  variant: string;
  frontMd: string;
  backMd: string;
}

/** Markdown de cada lado conforme tipo e variante. */
export function cardSides(c: FaceSource): { front: string; back: string } {
  if (c.type === 'cloze') {
    const n = Number(/^c(\d+)$/.exec(c.variant)?.[1] ?? 1);
    const extra = c.backMd.trim() ? `\n\n${c.backMd}` : '';
    return { front: clozeFront(c.frontMd, n), back: clozeBack(c.frontMd, n) + extra };
  }
  if (c.type === 'reversible' && c.variant === 'rev') {
    return { front: c.backMd, back: c.frontMd };
  }
  return { front: c.frontMd, back: c.backMd };
}

interface Props extends FaceSource {
  showBack: boolean;
  /** Injetável para testes: o LazyMarkdown não resolve em renderToStaticMarkup. */
  Renderer?: ComponentType<{ source: string }>;
}

export function CardFace({ showBack, Renderer = LazyMarkdown, ...source }: Props) {
  const { front, back } = cardSides(source);
  return (
    <div className="card-face">
      <section className="face face-front" aria-label="Frente">
        <Renderer source={front} />
      </section>
      {showBack && (
        <section className="face face-back" aria-label="Verso">
          <Renderer source={back} />
        </section>
      )}
    </div>
  );
}
