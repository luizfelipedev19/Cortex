import { describe, expect, it } from 'vitest';
import { createRequestGate, createSaveQueue } from './requestGate';
import type { SaveOutcome } from './requestGate';

describe('createRequestGate', () => {
  it('só o token mais recente vale', () => {
    const g = createRequestGate();
    const a = g.next();
    const b = g.next();
    expect(g.isCurrent(a)).toBe(false);
    expect(g.isCurrent(b)).toBe(true);
  });
  it('invalidate descarta a requisição em voo', () => {
    const g = createRequestGate();
    const a = g.next();
    g.invalidate();
    expect(g.isCurrent(a)).toBe(false);
  });
});

function harness() {
  const calls: { key: number; state: string }[] = [];
  const gates: ((o: SaveOutcome) => void)[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const q = createSaveQueue<number, string>({
    wait: () => Promise.resolve(),
    send: (key, state) => {
      calls.push({ key, state });
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      return new Promise<SaveOutcome>((resolve) =>
        gates.push((o) => {
          inFlight--;
          resolve(o);
        }),
      );
    },
  });
  const tick = () => new Promise((r) => setTimeout(r, 0));
  return { q, calls, gates, max: () => maxInFlight, tick };
}

describe('createSaveQueue', () => {
  it('uma requisição por vez e a última mudança sempre vence', async () => {
    const h = harness();
    h.q.push(0, 'a');
    h.q.push(0, 'b');
    h.q.push(0, 'c');
    expect(h.calls).toEqual([{ key: 0, state: 'a' }]);
    h.gates[0]!('ok');
    await h.tick();
    // 'b' foi sobrescrito por 'c' antes de ser enviado.
    expect(h.calls).toEqual([
      { key: 0, state: 'a' },
      { key: 0, state: 'c' },
    ]);
    h.gates[1]!('ok');
    await h.tick();
    expect(h.calls).toHaveLength(2);
    expect(h.max()).toBe(1);
    await expect(h.q.idle()).resolves.toBe(true);
  });

  it('serializa chaves diferentes, sem simultaneidade', async () => {
    const h = harness();
    h.q.push(0, 'a');
    h.q.push(1, 'x');
    expect(h.calls).toHaveLength(1);
    h.gates[0]!('ok');
    await h.tick();
    expect(h.calls[1]).toEqual({ key: 1, state: 'x' });
    h.gates[1]!('ok');
    await h.tick();
    expect(h.max()).toBe(1);
  });

  it('idle espera a fila esvaziar', async () => {
    const h = harness();
    h.q.push(0, 'a');
    let done = false;
    void h.q.idle().then((ok) => (done = ok));
    await h.tick();
    expect(done).toBe(false);
    h.gates[0]!('ok');
    await h.tick();
    expect(done).toBe(true);
  });

  it('falha transitória reenvia, mas com o estado mais novo se houve mudança no meio', async () => {
    const h = harness();
    h.q.push(0, 'a');
    h.q.push(0, 'b'); // chega durante o voo de 'a'
    h.gates[0]!('retry');
    await h.tick();
    expect(h.calls.map((c) => c.state)).toEqual(['a', 'b']);
    h.gates[1]!('ok');
    await h.tick();
    await expect(h.q.idle()).resolves.toBe(true);
    expect(h.max()).toBe(1);
  });

  it('retry sem mudança nova reenvia o mesmo estado; idle devolve false enquanto falha', async () => {
    const h = harness();
    h.q.push(0, 'a');
    h.gates[0]!('retry');
    await h.tick();
    expect(h.calls.map((c) => c.state)).toEqual(['a', 'a']);
    const failing = h.q.idle();
    h.gates[1]!('retry');
    await expect(failing).resolves.toBe(false);
    h.gates[2]!('ok');
    await h.tick();
  });

  it('drop descarta o item e segue; stop limpa a fila', async () => {
    const h = harness();
    h.q.push(0, 'a');
    h.q.push(1, 'b');
    h.gates[0]!('drop');
    await h.tick();
    expect(h.calls[1]).toEqual({ key: 1, state: 'b' });
    h.q.push(2, 'c');
    h.q.stop();
    h.gates[1]!('ok');
    await h.tick();
    expect(h.calls).toHaveLength(2);
    await expect(h.q.idle()).resolves.toBe(true);
  });
});
