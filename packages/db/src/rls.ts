import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AsyncLocalStorage } from 'node:async_hooks';
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import type { SessionScope } from '@hanyym/domain';
import { sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema/index.js';
import { auditLog } from './schema/tables.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;
export type DbTx = Parameters<Parameters<Database['transaction']>[0]>[0];

/**
 * Drizzle 0.45 membungkus error driver PostgreSQL dalam DrizzleQueryError
 * (`Failed query: ...`) dengan error asli di properti `cause`. Kembalikan
 * error asli agar pesan trigger/constraint (mis. CLOSING_LOCKED,
 * PAYROLL_SNAPSHOT_IMMUTABLE, uq_cn_once_per_sp_per_closing) tetap terbaca
 * oleh service dan handler API.
 */
function unwrapDbError(error: unknown): unknown {
  if (
    error &&
    typeof error === 'object' &&
    'cause' in error &&
    (error as { cause?: unknown }).cause instanceof Error &&
    error instanceof Error &&
    error.message.startsWith('Failed query:')
  ) {
    return (error as { cause: Error }).cause;
  }
  return error;
}

export interface DbConnectionHandle {
  db: Database;
  rawExec: (rawSql: string) => Promise<void>;
  close: () => Promise<void>;
  isPglite: boolean;
}

interface ScopedTransactionContext {
  handle: DbConnectionHandle;
  tx: DbTx;
  scope: SessionScope;
}

const PGLITE_INSTANCES_SYMBOL = Symbol.for('hanyym.db.pgliteInstances');
const DEFAULT_HANDLE_SYMBOL = Symbol.for('hanyym.db.defaultHandlePromise');

type GlobalDbRegistry = typeof globalThis & {
  [PGLITE_INSTANCES_SYMBOL]?: Map<string, Promise<PGlite>>;
  [DEFAULT_HANDLE_SYMBOL]?: Promise<DbConnectionHandle> | null;
};

const globalDbRegistry = globalThis as GlobalDbRegistry;
const pgliteInstances =
  globalDbRegistry[PGLITE_INSTANCES_SYMBOL] ??
  (globalDbRegistry[PGLITE_INSTANCES_SYMBOL] = new Map<string, Promise<PGlite>>());

const scopedTransactionContext = new AsyncLocalStorage<ScopedTransactionContext>();

function sameScope(left: SessionScope, right: SessionScope): boolean {
  return (
    left.userId === right.userId &&
    left.role === right.role &&
    left.warehouseId === right.warehouseId &&
    (left.partnerTeamId ?? null) === (right.partnerTeamId ?? null)
  );
}

async function getOrCreatePglite(target: string): Promise<PGlite> {
  if (target === 'memory' || target === ':memory:') {
    return PGlite.create({ extensions: { citext } });
  }
  const resolvedDir = path.isAbsolute(target) ? target : path.join(ROOT_DIR, target);
  let instancePromise = pgliteInstances.get(resolvedDir);
  if (!instancePromise) {
    instancePromise = PGlite.create(resolvedDir, { extensions: { citext } }).catch((err) => {
      pgliteInstances.delete(resolvedDir);
      throw err;
    });
    pgliteInstances.set(resolvedDir, instancePromise);
  }
  return instancePromise;
}

export async function createDbConnection(connectionUrl?: string): Promise<DbConnectionHandle> {
  const url = connectionUrl ?? process.env.DATABASE_URL ?? 'pglite://.pgdata';

  if (url.startsWith('pglite://')) {
    const target = url.slice('pglite://'.length) || '.pgdata';
    const pg = await getOrCreatePglite(target);
    const db = drizzlePglite(pg, { schema }) as unknown as Database;
    return {
      db,
      isPglite: true,
      rawExec: async (rawSql: string) => {
        await pg.exec(rawSql);
      },
      close: async () => {
        if (target === 'memory' || target === ':memory:') {
          await pg.close();
        }
      },
    };
  }

  const client = postgres(url, {
    max: 15,
    idle_timeout: 20,
    prepare: false,
    onnotice: () => {},
  });
  const db = drizzlePostgres(client, { schema }) as unknown as Database;
  return {
    db,
    isPglite: false,
    rawExec: async (rawSql: string) => {
      const reserved = await client.reserve();
      try {
        await reserved.unsafe(rawSql);
      } finally {
        reserved.release();
      }
    },
    close: async () => {
      await client.end();
    },
  };
}

export function getDbHandle(): Promise<DbConnectionHandle> {
  if (!globalDbRegistry[DEFAULT_HANDLE_SYMBOL]) {
    globalDbRegistry[DEFAULT_HANDLE_SYMBOL] = createDbConnection().catch((err) => {
      globalDbRegistry[DEFAULT_HANDLE_SYMBOL] = null;
      throw err;
    });
  }
  return globalDbRegistry[DEFAULT_HANDLE_SYMBOL];
}

export async function closeDb(): Promise<void> {
  const activeHandle = globalDbRegistry[DEFAULT_HANDLE_SYMBOL];
  if (activeHandle) {
    const handle = await activeHandle;
    await handle.close();
    globalDbRegistry[DEFAULT_HANDLE_SYMBOL] = null;
  }
  for (const [, p] of pgliteInstances) {
    const pg = await p;
    await pg.close();
  }
  pgliteInstances.clear();
}

export function extractRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) {
    return result as T[];
  }
  if (
    result !== null &&
    typeof result === 'object' &&
    'rows' in result &&
    Array.isArray((result as { rows: unknown }).rows)
  ) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

export type TxIsolation = 'read committed' | 'repeatable read' | 'serializable';

export async function withScopedTx<T>(
  scope: SessionScope,
  fn: (tx: DbTx) => Promise<T>,
  options?: { isolationLevel?: TxIsolation; handle?: DbConnectionHandle },
): Promise<T> {
  const inherited = scopedTransactionContext.getStore();
  if (
    inherited &&
    sameScope(inherited.scope, scope) &&
    (!options?.handle || options.handle === inherited.handle)
  ) {
    return fn(inherited.tx);
  }

  const handle = options?.handle ?? (await getDbHandle());
  const isolationLevel = options?.isolationLevel ?? 'read committed';

  try {
    return await handle.db.transaction(
      async (tx) => {
        if (handle.isPglite) {
          await tx.execute(sql`SET LOCAL ROLE hanyym_app`);
        }
        await tx.execute(sql`SELECT set_config('app.role', ${scope.role}, true)`);
        await tx.execute(sql`SELECT set_config('app.warehouse_id', ${scope.warehouseId ?? ''}, true)`);
        await tx.execute(sql`SELECT set_config('app.user_id', ${scope.userId}, true)`);
        return scopedTransactionContext.run({ handle, tx, scope }, () => fn(tx));
      },
      { isolationLevel },
    );
  } catch (error) {
    throw unwrapDbError(error);
  }
}

export async function withSystemTx<T>(
  fn: (tx: DbTx) => Promise<T>,
  options?: { isolationLevel?: TxIsolation; handle?: DbConnectionHandle },
): Promise<T> {
  const handle = options?.handle ?? (await getDbHandle());
  const isolationLevel = options?.isolationLevel ?? 'read committed';

  try {
    return await handle.db.transaction(
      async (tx) => {
        await tx.execute(sql`SELECT set_config('app.role', 'OWNER', true)`);
        await tx.execute(sql`SELECT set_config('app.warehouse_id', '', true)`);
        await tx.execute(
          sql`SELECT set_config('app.user_id', '00000000-0000-0000-0000-000000000000', true)`,
        );
        return fn(tx);
      },
      { isolationLevel },
    );
  } catch (error) {
    throw unwrapDbError(error);
  }
}

export async function writeAuditLog(
  tx: DbTx,
  params: {
    scope: SessionScope;
    warehouseId?: string | null;
    entity: string;
    entityId: string;
    action: string;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
  },
): Promise<void> {
  await tx.insert(auditLog).values({
    actorId: params.scope.userId,
    actorRole: params.scope.role,
    warehouseId: params.warehouseId ?? params.scope.warehouseId,
    entity: params.entity,
    entityId: params.entityId,
    action: params.action,
    before: params.before ?? null,
    after: params.after ?? null,
  });
}
