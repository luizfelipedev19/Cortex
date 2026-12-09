import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import {
  cardDetailSchema,
  noteSchema,
  settingsSchema,
  topicSchema,
  trackSchema,
} from '@cortex/shared';
import type { CardDetail, Note, Settings } from '@cortex/shared';
import { uniq } from './session.js';
import type { Harness } from './session.js';

/**
 * Fixtures isoladas por arquivo de teste. Tudo que é criado carrega `sfx` (front, título ou nome de
 * tag), então o cleanup só toca no que este arquivo criou: o banco de dev do usuário tem dados reais.
 */
export class Fixtures {
  readonly sfx = randomUUID().replace(/-/g, '').slice(0, 10);
  readonly cardIds = new Set<string>();
  readonly noteIds = new Set<string>();
  readonly trackIds = new Set<string>();

  constructor(private readonly harness: () => Harness) {}

  private get h(): Harness {
    return this.harness();
  }

  tag(base: string): string {
    return `${base}-${this.sfx}`;
  }

  /** POST /cards cru: registra o id para limpeza mesmo quando o teste esperava erro. */
  async postCard(payload: Record<string, unknown>): Promise<LightMyRequestResponse> {
    const res = await this.h.api('POST', '/cards', payload);
    if (res.statusCode === 201) {
      const id = (res.json() as { id?: unknown }).id;
      if (typeof id === 'string') this.cardIds.add(id);
    }
    return res;
  }

  async createCard(input: Record<string, unknown> = {}): Promise<CardDetail> {
    const payload = {
      type: 'basic',
      frontMd: `frente ${this.sfx} ${randomUUID()}`,
      backMd: 'verso',
      tags: [],
      ...input,
    };
    const res = await this.postCard(payload);
    expect(res.statusCode, res.body).toBe(201);
    const id = (res.json() as { id: string }).id;
    return this.getCard(id);
  }

  async getCard(id: string): Promise<CardDetail> {
    const res = await this.h.api('GET', `/cards/${id}`);
    expect(res.statusCode, res.body).toBe(200);
    return cardDetailSchema.parse(res.json());
  }

  async createNote(
    input: Partial<{ title: string; bodyMd: string; topicIds: string[]; tags: string[] }> = {},
  ): Promise<Note> {
    const payload = {
      title: uniq(`note ${this.sfx}`),
      bodyMd: 'corpo',
      topicIds: [],
      tags: [],
      ...input,
    };
    const res = await this.h.api('POST', '/notes', payload);
    expect(res.statusCode, res.body).toBe(201);
    const n = noteSchema.parse(res.json());
    this.noteIds.add(n.id);
    return n;
  }

  async mkTrack(): Promise<string> {
    const res = await this.h.api('POST', '/tracks', { name: uniq(`track ${this.sfx}`) });
    expect(res.statusCode).toBe(201);
    const t = trackSchema.parse(res.json());
    this.trackIds.add(t.id);
    return t.id;
  }

  async mkTopic(trackId: string, parentId?: string): Promise<string> {
    const res = await this.h.api('POST', '/topics', {
      trackId,
      parentId,
      name: uniq(`topic ${this.sfx}`),
    });
    expect([200, 201]).toContain(res.statusCode);
    return topicSchema.parse(res.json()).id;
  }

  /** Itens (review_items) do card, direto do banco, incluindo os deletados. */
  itemsOf(cardId: string) {
    return this.h.prisma.reviewItem.findMany({ where: { cardId }, orderBy: { variant: 'asc' } });
  }

  async cleanup(): Promise<void> {
    const { prisma } = this.h;
    // Rede de segurança: cards cujo id não foi capturado mas que carregam o sufixo.
    const stray = await prisma.card.findMany({
      where: { frontMd: { contains: this.sfx } },
      select: { id: true },
    });
    for (const s of stray) this.cardIds.add(s.id);
    const cardIds = [...this.cardIds];
    if (cardIds.length > 0) {
      // card_reviews.card_id é NoAction: precisa sair antes dos cards.
      await prisma.cardReview.deleteMany({ where: { cardId: { in: cardIds } } });
      await prisma.cardTag.deleteMany({ where: { cardId: { in: cardIds } } });
      await prisma.reviewItem.deleteMany({ where: { cardId: { in: cardIds } } });
      await prisma.card.deleteMany({ where: { id: { in: cardIds } } });
    }
    const strayNotes = await prisma.note.findMany({
      where: { title: { contains: this.sfx } },
      select: { id: true },
    });
    for (const n of strayNotes) this.noteIds.add(n.id);
    if (this.noteIds.size > 0) {
      await prisma.note.deleteMany({ where: { id: { in: [...this.noteIds] } } });
    }
    await prisma.tag.deleteMany({ where: { name: { contains: this.sfx } } });
    for (const id of this.trackIds) {
      const res = await this.h.api('DELETE', `/tracks/${id}`);
      if (res.statusCode !== 204 && res.statusCode !== 404) {
        for (let guard = 0; guard < 50; guard++) {
          const del = await prisma.topic.deleteMany({
            where: { trackId: id, children: { none: {} } },
          });
          if (del.count === 0) break;
        }
        await prisma.track.deleteMany({ where: { id } });
      }
    }
  }
}

export async function readSettings(h: Harness): Promise<Settings> {
  const res = await h.api('GET', '/settings');
  expect(res.statusCode).toBe(200);
  return settingsSchema.parse(res.json());
}

/** Snapshot das linhas de `settings` (globais) para restaurar exatamente no fim. */
export async function snapshotSettings(h: Harness): Promise<() => Promise<void>> {
  const rows = await h.prisma.setting.findMany({
    where: { userId: h.userId },
    select: { userId: true, key: true, value: true },
  });
  return async () => {
    await h.prisma.$transaction([
      h.prisma.setting.deleteMany({ where: { userId: h.userId } }),
      h.prisma.setting.createMany({ data: rows }),
    ]);
  };
}

/** study_day (DATE) gravado pelo Prisma como meia-noite UTC → 'YYYY-MM-DD'. */
export const dayKeyOf = (d: Date): string => d.toISOString().slice(0, 10);

/**
 * Instante bem antigo para pôr nossos itens na frente da fila (ordem nextReview asc).
 * Decrescente por chamada: o item forçado mais recentemente fica à frente dos anteriores.
 */
let ancientSeq = 0;
export function ancient(): Date {
  ancientSeq += 1;
  return new Date(Date.UTC(2000, 0, 1) - ancientSeq * 60_000);
}

export const qs = (params: Record<string, string | number | undefined>): string => {
  const entries = Object.entries(params).filter(
    (e): e is [string, string | number] => e[1] !== undefined,
  );
  const s = new URLSearchParams(
    entries.map(([k, v]): [string, string] => [k, String(v)]),
  ).toString();
  return s ? `?${s}` : '';
};
