import { Prisma } from '../generated/prisma/client.js';

const SQL_DEADLOCK = 1205;

// Código nativo do SQL Server quando o erro vem do driver direto ou embrulhado pelo adapter do Prisma.
function nativeCode(e: unknown): number | undefined {
  const err = e as {
    number?: number;
    originalError?: { number?: number };
    meta?: { driverAdapterError?: { cause?: { originalCode?: number | string; number?: number } } };
  };
  const cause = err.meta?.driverAdapterError?.cause;
  const raw = err.number ?? err.originalError?.number ?? cause?.number ?? cause?.originalCode;
  return raw === undefined ? undefined : Number(raw);
}

// Deadlock/falha de serialização: P2034 do Prisma ou 1205 nativo. Nunca por regex na mensagem.
export function isDeadlockOrSerialization(e: unknown): boolean {
  return (
    (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034') ||
    nativeCode(e) === SQL_DEADLOCK
  );
}

export const isPoolExhausted = (e: unknown): boolean =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2028';
