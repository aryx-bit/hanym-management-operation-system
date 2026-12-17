import 'dotenv/config';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import {
  createDbConnection,
  extractRows,
  type DbConnectionHandle,
} from './rls.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function resolveMigrationsDir(): string {
  const candidates = [
    path.resolve(HERE, '../migrations'),
    path.resolve(process.cwd(), 'packages/db/migrations'),
    path.resolve(process.cwd(), '../../packages/db/migrations'),
  ];
  return candidates.find((dir) => existsSync(dir)) ?? candidates[0]!;
}
const MIGRATIONS = [
  { version: '0001', up: '0001_up.sql', down: '0001_down.sql' },
  {
    version: '0002',
    up: '0002_auth_login_rate_limits_up.sql',
    down: '0002_auth_login_rate_limits_down.sql',
  },
  {
    version: '0003',
    up: '0003_payroll_snapshot_immutability_up.sql',
    down: '0003_payroll_snapshot_immutability_down.sql',
  },
] as const;

export async function runMigrations(
  direction: 'up' | 'down' = 'up',
  options?: { customUrl?: string; handle?: DbConnectionHandle },
): Promise<void> {
  const externalHandle = options?.handle;
  const url = options?.customUrl ?? process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL ?? 'pglite://.pgdata';
  const handle = externalHandle ?? (await createDbConnection(url));

  try {
    await handle.rawExec(`
      CREATE TABLE IF NOT EXISTS _hanyym_migrations (
        version text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    const appliedResult = await handle.db.execute(sql`SELECT version FROM _hanyym_migrations`);
    const applied = new Set(
      extractRows<{ version: string }>(appliedResult).map((row) => row.version),
    );

    const migrationsDir = resolveMigrationsDir();

    if (direction === 'down') {
      for (const migration of [...MIGRATIONS].reverse()) {
        if (!applied.has(migration.version)) continue;
        const downSql = await readFile(path.join(migrationsDir, migration.down), 'utf8');
        await handle.rawExec(
          `BEGIN;\n${downSql}\nDELETE FROM _hanyym_migrations WHERE version = '${migration.version}';\nCOMMIT;`,
        );
      }
      return;
    }

    for (const migration of MIGRATIONS) {
      if (applied.has(migration.version)) continue;
      const upSql = await readFile(path.join(migrationsDir, migration.up), 'utf8');
      await handle.rawExec(`
        BEGIN;
        ${upSql}
        INSERT INTO _hanyym_migrations (version) VALUES ('${migration.version}') ON CONFLICT (version) DO NOTHING;
        COMMIT;
      `);
      applied.add(migration.version);
    }
  } finally {
    if (!externalHandle) {
      await handle.close();
    }
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const dir = process.argv.includes('--down') ? 'down' : 'up';
  runMigrations(dir)
    .then(() => {
      console.log(`Migrasi ${dir.toUpperCase()} selesai diterapkan.`);
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
