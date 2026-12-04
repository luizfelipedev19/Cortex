/** Descarta respostas obsoletas: só a requisição do token mais recente (e não invalidado) vale. */
export function createRequestGate() {
  let current = 0;
  return {
    next: () => ++current,
    isCurrent: (token: number) => token === current,
    invalidate: () => {
      current++;
    },
  };
}

export type SaveOutcome = 'ok' | 'retry' | 'drop';

export interface SaveQueueOptions<K, S> {
  /** 'retry' = falha transitória (rede/5xx): reenvia; 'drop' = definitiva: descarta o item. */
  send: (key: K, state: S) => Promise<SaveOutcome>;
  wait?: (ms: number) => Promise<void>;
  onStatus?: (s: { pending: number; failing: boolean }) => void;
}

const RETRY_MS = [500, 1000, 2000, 4000];

/**
 * Fila de salvamento: nunca duas requisições em voo e, por chave, só o ÚLTIMO estado é enviado
 * (estados intermediários ainda não enviados são sobrescritos).
 */
export function createSaveQueue<K, S>(opts: SaveQueueOptions<K, S>) {
  const wait = opts.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const pending = new Map<K, S>();
  let running = false;
  let failing = false;
  let stopped = false;
  let waiters: (() => void)[] = [];

  const notify = () => {
    opts.onStatus?.({ pending: pending.size + (running ? 1 : 0), failing });
    if (!running || failing) {
      const w = waiters;
      waiters = [];
      for (const fn of w) fn();
    }
  };

  async function drain() {
    running = true;
    let attempt = 0;
    while (pending.size > 0 && !stopped) {
      const [key, state] = pending.entries().next().value as [K, S];
      pending.delete(key);
      const out = await opts.send(key, state);
      if (stopped) break;
      if (out === 'retry') {
        // Estado mais novo da mesma chave (enfileirado durante o voo) vence o antigo.
        if (!pending.has(key)) pending.set(key, state);
        failing = true;
        notify();
        await wait(RETRY_MS[Math.min(attempt++, RETRY_MS.length - 1)]!);
      } else {
        attempt = 0;
        failing = false;
        notify();
      }
    }
    running = false;
    notify();
  }

  return {
    push(key: K, state: S) {
      if (stopped) return;
      pending.set(key, state);
      if (!running) void drain();
      else notify();
    },
    /** Resolve true quando a fila esvaziou; false se há falha em andamento (não vale esperar). */
    idle(): Promise<boolean> {
      if (!running && pending.size === 0) return Promise.resolve(true);
      if (failing) return Promise.resolve(false);
      return new Promise((resolve) => {
        waiters.push(() => resolve(!failing && pending.size === 0));
      });
    },
    /** Descarta tudo (exame finalizado/pausado no servidor: reenviar não faz sentido). */
    stop() {
      stopped = true;
      pending.clear();
      failing = false;
      notify();
    },
    resume() {
      stopped = false;
    },
  };
}
