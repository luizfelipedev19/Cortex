import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, settingsSchema } from '@cortex/shared';
import type { Settings } from '@cortex/shared';
import { setupHarness } from './helpers/session.js';
import type { Harness } from './helpers/session.js';

// settings é global e compartilhado: guardamos as linhas originais e restauramos no fim.
let h: Harness;
let snapshot: Array<{ userId: string; key: string; value: string }> = [];

async function restoreSnapshot(): Promise<void> {
  await h.prisma.$transaction([
    h.prisma.setting.deleteMany({ where: { userId: h.userId } }),
    h.prisma.setting.createMany({ data: snapshot }),
  ]);
}

beforeAll(async () => {
  h = await setupHarness();
  snapshot = await h.prisma.setting.findMany({
    where: { userId: h.userId },
    select: { userId: true, key: true, value: true },
  });
});

afterAll(async () => {
  if (!h) return;
  await restoreSnapshot();
  await h.close();
});

async function getSettings(): Promise<Settings> {
  const res = await h.api('GET', '/settings');
  expect(res.statusCode).toBe(200);
  const body = res.json() as Record<string, unknown>;
  expect(Object.keys(body).sort()).toEqual(['autoCardOnWrong', 'dailyNewLimit', 'dailyReviewLimit', 'dailyStudyGoalMin', 'reminderEnabled', 'reminderTime', 'timezone']);
  return settingsSchema.parse(body);
}

describe('401 sem cookie (settings)', () => {
  it('GET /settings', async () => {
    const res = await h.anon('GET', '/settings');
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'unauthorized' });
  });

  it('PATCH /settings não altera nada', async () => {
    const before = await getSettings();
    const res = await h.anon('PATCH', '/settings', {
      dailyNewLimit: before.dailyNewLimit === 7 ? 8 : 7,
    });
    expect(res.statusCode).toBe(401);
    expect(await getSettings()).toEqual(before);
  });
});

describe('GET /settings', () => {
  it('shape {dailyNewLimit, dailyReviewLimit, timezone} válido', async () => {
    await getSettings();
  });

  it('sem nenhuma chave gravada → defaults do ADR', async () => {
    // Janela curta: outros arquivos podem ler settings em paralelo; restauramos no finally.
    try {
      await h.prisma.setting.deleteMany({ where: { userId: h.userId } });
      const s = await getSettings();
      expect(s).toEqual({
        dailyNewLimit: 20,
        dailyReviewLimit: 200,
        timezone: 'America/Sao_Paulo',
        dailyStudyGoalMin: 0,
        autoCardOnWrong: true,
        reminderEnabled: false,
        reminderTime: '19:00',
      });
      expect(s).toEqual(DEFAULT_SETTINGS);
    } finally {
      await restoreSnapshot();
    }
  });

  it('chave ausente cai no default; as presentes são respeitadas', async () => {
    try {
      await h.prisma.setting.deleteMany({ where: { userId: h.userId } });
      const res = await h.api('PATCH', '/settings', { dailyNewLimit: 33 });
      expect(res.statusCode).toBe(200);
      expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, dailyNewLimit: 33 });
    } finally {
      await restoreSnapshot();
    }
  });
});

describe('PATCH /settings', () => {
  it('parcial: altera só dailyNewLimit', async () => {
    const before = await getSettings();
    const target = before.dailyNewLimit === 41 ? 42 : 41;
    const res = await h.api('PATCH', '/settings', { dailyNewLimit: target });
    expect(res.statusCode).toBe(200);
    const after = await getSettings();
    expect(after).toEqual({ ...before, dailyNewLimit: target });
  });

  it('resposta do PATCH é o Settings completo e atualizado', async () => {
    const before = await getSettings();
    const target = before.dailyReviewLimit === 321 ? 322 : 321;
    const res = await h.api('PATCH', '/settings', { dailyReviewLimit: target });
    expect(res.statusCode).toBe(200);
    expect(settingsSchema.parse(res.json())).toEqual({ ...before, dailyReviewLimit: target });
    expect(await getSettings()).toEqual({ ...before, dailyReviewLimit: target });
  });

  it('parcial: altera só timezone', async () => {
    const before = await getSettings();
    const tz = before.timezone === 'America/New_York' ? 'Europe/Lisbon' : 'America/New_York';
    const res = await h.api('PATCH', '/settings', { timezone: tz });
    expect(res.statusCode).toBe(200);
    expect(await getSettings()).toEqual({ ...before, timezone: tz });
  });

  it('vários campos de uma vez', async () => {
    const res = await h.api('PATCH', '/settings', {
      dailyNewLimit: 5,
      dailyReviewLimit: 50,
      timezone: 'UTC',
    });
    expect(res.statusCode).toBe(200);
    expect(await getSettings()).toEqual({
      dailyNewLimit: 5,
      dailyReviewLimit: 50,
      timezone: 'UTC',
      dailyStudyGoalMin: 0,
      autoCardOnWrong: true,
      reminderEnabled: false,
      reminderTime: '19:00',
    });
  });

  it('body vazio → 200 sem alterar', async () => {
    const before = await getSettings();
    const res = await h.api('PATCH', '/settings', {});
    expect(res.statusCode).toBe(200);
    expect(await getSettings()).toEqual(before);
  });

  it('limites 0 aceitos (pausar novos/revisões)', async () => {
    const res = await h.api('PATCH', '/settings', { dailyNewLimit: 0, dailyReviewLimit: 0 });
    expect(res.statusCode).toBe(200);
    const s = await getSettings();
    expect(s.dailyNewLimit).toBe(0);
    expect(s.dailyReviewLimit).toBe(0);
  });

  it('timezone inválido → 400 {error:"invalid_timezone"} e nada muda', async () => {
    const before = await getSettings();
    const res = await h.api('PATCH', '/settings', { timezone: 'Mars/Phobos' });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'invalid_timezone' });
    expect(await getSettings()).toEqual(before);
  });

  it('PATCH misto com timezone inválido não aplica os campos válidos', async () => {
    const before = await getSettings();
    const res = await h.api('PATCH', '/settings', {
      dailyNewLimit: before.dailyNewLimit === 77 ? 78 : 77,
      timezone: 'Not/AZone',
    });
    expect(res.statusCode).toBe(400);
    expect(await getSettings()).toEqual(before);
  });

  it.each([
    ['dailyNewLimit negativo', { dailyNewLimit: -1 }],
    ['dailyReviewLimit negativo', { dailyReviewLimit: -5 }],
    ['dailyNewLimit decimal', { dailyNewLimit: 1.5 }],
    ['dailyNewLimit string', { dailyNewLimit: '10' }],
    ['dailyNewLimit acima do máximo', { dailyNewLimit: 10000 }],
    ['dailyReviewLimit acima do máximo', { dailyReviewLimit: 100000 }],
    ['timezone vazio', { timezone: '' }],
    ['timezone não-string', { timezone: 3 }],
  ])('400: %s, sem alterar', async (_l, payload) => {
    const before = await getSettings();
    const res = await h.api('PATCH', '/settings', payload);
    expect(res.statusCode).toBe(400);
    expect(await getSettings()).toEqual(before);
  });
});
