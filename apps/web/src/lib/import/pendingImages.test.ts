import { describe, expect, it } from 'vitest';
import { resolvePendingImages } from './pendingImages';

const blob = (t: string) => new Blob([t]);

describe('resolvePendingImages', () => {
  it('troca marcadores pela URL e envia cada imagem uma vez', async () => {
    const calls: string[] = [];
    const upload = async (b: Blob) => {
      calls.push(String(b.size));
      return '/api/v1/note-images/abc';
    };
    const done = new Map<string, string | null>();
    const images = new Map([['1', blob('x')]]);
    const a = await resolvePendingImages('a ![](pending-image:1) b', images, upload, done);
    const b = await resolvePendingImages('![fig](pending-image:1)', images, upload, done);
    expect(a.md).toBe('a ![imagem](/api/v1/note-images/abc) b');
    expect(b.md).toBe('![fig](/api/v1/note-images/abc)');
    expect(calls).toHaveLength(1);
  });

  it('remove e conta as imagens que falham', async () => {
    const r = await resolvePendingImages(
      'x ![](pending-image:1) y ![](pending-image:2)',
      new Map([['1', blob('x')]]),
      async () => {
        throw new Error('falhou');
      },
      new Map(),
    );
    expect(r.md).toBe('x  y ');
    expect(r.skipped).toBe(2);
  });
});
