import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Contexto do usuário da requisição. O objeto é criado no início da requisição (antes da
 * autenticação) e preenchido depois, para que todo código chamado pelo handler enxergue o mesmo dono.
 */
export interface TenantStore {
  userId: string | null;
}

export const tenantStorage = new AsyncLocalStorage<TenantStore>();

/** Consulta a dados de um usuário sem usuário no contexto: é sempre um bug, então falha em vez de vazar. */
export class TenantContextError extends Error {
  constructor() {
    super('Consulta a dados de usuário sem contexto de usuário.');
    this.name = 'TenantContextError';
  }
}

/** Dono dos dados da requisição atual. Lança se não houver (falha fechada). */
export function currentUserId(): string {
  const userId = tenantStorage.getStore()?.userId;
  if (!userId) throw new TenantContextError();
  return userId;
}

/** Executa `fn` como o usuário dado (scripts, testes e tarefas fora de uma requisição). */
export function runAsUser<T>(userId: string, fn: () => T | PromiseLike<T>): Promise<T> {
  // `await` dentro do contexto: as consultas do Prisma são preguiçosas e só executam quando aguardadas.
  return tenantStorage.run({ userId }, async () => await fn());
}
