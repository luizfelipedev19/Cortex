import type { PrismaClient } from '../generated/prisma/client.js';
import { AppError } from './errors.js';
import { FK_FIELDS } from './tenant-fks.js';
import { currentUserId } from './tenant.js';

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Operações cujo `where` é uma chave única (aceita filtros extras no topo, "extendedWhereUnique"). */
const UNIQUE_WHERE = new Set(['findUnique', 'findUniqueOrThrow', 'update', 'delete']);
/** Operações com `where` livre. */
const FREE_WHERE = new Set([
  'findFirst', 'findFirstOrThrow', 'findMany', 'count', 'aggregate', 'groupBy',
  'updateMany', 'updateManyAndReturn', 'deleteMany',
]);

/** Escritas aninhadas que apontariam para linhas existentes sem passar pelo escopo. */
const UNSAFE_NESTED = new Set(['connect', 'set', 'disconnect', 'update', 'upsert', 'delete', 'updateMany']);

class UnsafeNestedWrite extends Error {
  constructor(op: string) {
    super(`Escrita aninhada "${op}" não é permitida em modelos com dono (use consultas explícitas).`);
    this.name = 'UnsafeNestedWrite';
  }
}

const RELATION_OPS = [
  'create', 'createMany', 'connect', 'connectOrCreate', 'disconnect', 'update', 'upsert', 'delete', 'deleteMany', 'updateMany',
];

/**
 * É uma escrita em relação (e não um valor de coluna)? `set` sozinho é operação de coluna
 * (`{ set: 5 }`); em relação ele recebe uma lista de chaves.
 */
function isRelationWrite(v: Obj): boolean {
  return RELATION_OPS.some((op) => op in v) || (Array.isArray(v.set) && v.set.length >= 0);
}

/** Marca com o dono toda criação aninhada e recusa as que referenciam linhas existentes. */
function scopeNested(value: unknown, userId: string): unknown {
  if (Array.isArray(value)) return value.map((v) => scopeNested(v, userId));
  if (!isObj(value)) return value;
  const out: Obj = {};
  for (const [key, v] of Object.entries(value)) {
    if (isObj(v) && isRelationWrite(v)) {
      const rel: Obj = {};
      for (const [op, arg] of Object.entries(v)) {
        if (UNSAFE_NESTED.has(op)) throw new UnsafeNestedWrite(op);
        if (op === 'create') rel[op] = withOwner(arg, userId);
        else if (op === 'createMany' && isObj(arg)) rel[op] = { ...arg, data: withOwner(arg.data, userId) };
        else if (op === 'deleteMany') rel[op] = scopeWhere(arg, userId);
        else throw new UnsafeNestedWrite(op);
      }
      out[key] = rel;
    } else {
      out[key] = v;
    }
  }
  return out;
}

function withOwner(data: unknown, userId: string): unknown {
  if (Array.isArray(data)) return data.map((d) => withOwner(d, userId));
  if (!isObj(data)) return data;
  return { ...(scopeNested(data, userId) as Obj), userId };
}

function scopeWhere(where: unknown, userId: string): Obj {
  return isObj(where) && Object.keys(where).length > 0 ? { AND: [where, { userId }] } : { userId };
}

/** Em `update`, o dono nunca pode ser trocado. */
function stripOwner(data: unknown): unknown {
  if (!isObj(data)) return data;
  const rest = { ...data };
  delete rest.userId;
  delete rest.user;
  return rest;
}

/** Valores de FK presentes nos dados de escrita (escalares diretos e `{ set }`). */
function collectFkValues(model: string, data: unknown): Map<string, Set<string>> {
  const fks = FK_FIELDS[model];
  const found = new Map<string, Set<string>>();
  if (!fks) return found;
  const rows = Array.isArray(data) ? data : [data];
  for (const row of rows) {
    if (!isObj(row)) continue;
    for (const field of Object.keys(fks)) {
      let v = row[field];
      if (isObj(v) && 'set' in v) v = v.set;
      if (typeof v !== 'string') continue;
      const set = found.get(field) ?? new Set<string>();
      set.add(v.toLowerCase());
      found.set(field, set);
    }
  }
  return found;
}

/**
 * Cliente do Prisma com escopo de usuário: toda leitura filtra por `userId`, toda criação grava o
 * dono da requisição e toda referência (FK) enviada precisa apontar para linha do mesmo dono.
 * Sem usuário no contexto a consulta falha (nunca devolve dados). O modelo `User` não tem escopo.
 * SQL manual (`$queryRaw`) NÃO passa por aqui: use `currentUserId()` e filtre por `user_id`.
 */
export function withTenantScope(base: PrismaClient): PrismaClient {
  async function assertOwned(model: string, data: unknown, userId: string): Promise<void> {
    const found = collectFkValues(model, data);
    for (const [field, ids] of found) {
      const target = FK_FIELDS[model]![field]!;
      const delegate = (base as unknown as Record<string, { count(a: unknown): Promise<number> }>)[lowerFirst(target)];
      if (!delegate) throw new Error(`Modelo desconhecido na validação de FK: ${target}`);
      const list = [...ids];
      const owned = await delegate.count({ where: { id: { in: list }, userId } });
      if (owned !== list.length) throw new AppError(400, 'invalid_reference');
    }
  }

  return base.$extends({
    name: 'tenant-scope',
    query: {
      $allModels: {
        async $allOperations(params) {
          const { model, operation, args, query } = params;
          if (model === 'User') return query(args);
          const userId = currentUserId();
          const a = (args ?? {}) as Obj;
          // Dentro de transação a verificação de FK, feita por outra conexão, não enxerga linhas ainda não
          // gravadas e espera os bloqueios da própria transação. Lá valem as checagens de cada serviço
          // (sempre com este cliente com escopo) e os testes de isolamento.
          const inTransaction = Boolean((params as { __internalParams?: { transaction?: unknown } }).__internalParams?.transaction);
          const guard = (data: unknown) => (inTransaction ? Promise.resolve() : assertOwned(model, data, userId));

          if (UNIQUE_WHERE.has(operation)) {
            a.where = { ...(a.where as Obj), userId };
          } else if (FREE_WHERE.has(operation)) {
            a.where = scopeWhere(a.where, userId);
          }

          switch (operation as string) {
            case 'create':
              await guard(a.data);
              a.data = withOwner(a.data, userId);
              break;
            case 'createMany':
            case 'createManyAndReturn':
              await guard(a.data);
              a.data = withOwner(a.data, userId);
              break;
            case 'upsert':
              a.where = { ...(a.where as Obj), userId };
              await guard(a.create);
              await guard(a.update);
              a.create = withOwner(a.create, userId);
              a.update = scopeNested(stripOwner(a.update), userId);
              break;
            case 'update':
            case 'updateMany':
            case 'updateManyAndReturn':
              await guard(a.data);
              a.data = scopeNested(stripOwner(a.data), userId);
              break;
            default:
              break;
          }
          return query(a);
        },
      },
    },
  }) as unknown as PrismaClient;
}
