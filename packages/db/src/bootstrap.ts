import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { runMigrations } from './migrate.js';
import { hashPassword } from './password.js';
import { createDbConnection, type DbConnectionHandle, withSystemTx } from './rls.js';
import { products, users } from './schema/tables.js';

function databaseTarget(connectionUrl: string): string {
  if (connectionUrl.startsWith('pglite://')) {
    const target = connectionUrl.slice('pglite://'.length) || '.pgdata';
    return `pglite://${path.resolve(target)}`;
  }
  const parsed = new URL(connectionUrl);
  return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
}

function databaseUsername(connectionUrl: string): string | null {
  if (connectionUrl.startsWith('pglite://')) return null;
  const username = new URL(connectionUrl).username;
  return username ? decodeURIComponent(username) : null;
}

export async function bootstrapSystem(options?: {
  ownerEmail?: string;
  ownerPassword?: string;
  ownerName?: string;
  connectionUrl?: string;
  handle?: DbConnectionHandle;
}): Promise<{ ownerEmail: string; createdOwner: boolean }> {
  const ownerEmail = options?.ownerEmail ?? process.env.BOOTSTRAP_OWNER_EMAIL ?? 'owner@hanyym.id';
  const ownerName = options?.ownerName ?? 'Owner HANYYM';

  const externalHandle = options?.handle;
  const appConnectionUrl =
    options?.connectionUrl ?? process.env.DATABASE_URL ?? 'pglite://.pgdata';
  const migrationUrl =
    !externalHandle && !options?.connectionUrl
      ? process.env.MIGRATION_DATABASE_URL?.trim()
      : undefined;
  if (
    process.env.NODE_ENV === 'production' &&
    !externalHandle &&
    !options?.connectionUrl &&
    !migrationUrl
  ) {
    throw new Error('MIGRATION_DATABASE_URL wajib dikonfigurasi untuk production');
  }
  if (migrationUrl && databaseTarget(migrationUrl) !== databaseTarget(appConnectionUrl)) {
    throw new Error('MIGRATION_DATABASE_URL dan DATABASE_URL harus menunjuk database yang sama');
  }
  if (
    process.env.NODE_ENV === 'production' &&
    migrationUrl &&
    databaseUsername(migrationUrl) === databaseUsername(appConnectionUrl)
  ) {
    throw new Error('MIGRATION_DATABASE_URL harus memakai role database DDL terpisah dari DATABASE_URL');
  }
  const handle = externalHandle ?? (await createDbConnection(appConnectionUrl));
  let migrationHandle: DbConnectionHandle | null = null;

  try {
    if (migrationUrl && migrationUrl !== appConnectionUrl) {
      migrationHandle = await createDbConnection(migrationUrl);
    }
    await runMigrations('up', { handle: migrationHandle ?? handle });

    return await withSystemTx(
      async (tx) => {
        const defaultProducts = [
          { sku: 'BTL-UNGU', variant: 'UNGU' as const, name: 'Botol Kesehatan HANYYM Ungu' },
          { sku: 'BTL-HIJAU', variant: 'HIJAU' as const, name: 'Botol Kesehatan HANYYM Hijau' },
          { sku: 'BTL-BIRU', variant: 'BIRU' as const, name: 'Botol Kesehatan HANYYM Biru' },
        ];

        for (const item of defaultProducts) {
          await tx
            .insert(products)
            .values(item)
            .onConflictDoNothing({ target: products.sku });
        }

        const existing = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, ownerEmail))
          .limit(1);

        if (existing.length > 0) {
          return { ownerEmail, createdOwner: false };
        }

        const configuredOwnerPassword =
          options?.ownerPassword ?? process.env.BOOTSTRAP_OWNER_PASSWORD;
        if (!configuredOwnerPassword && process.env.NODE_ENV === 'production') {
          throw new Error(
            'BOOTSTRAP_OWNER_PASSWORD wajib dikonfigurasi sebelum membuat akun OWNER pertama di production',
          );
        }
        const ownerPassword = configuredOwnerPassword ?? 'HanyymOwner#2026';
        const passwordHash = await hashPassword(ownerPassword);
        await tx.insert(users).values({
          email: ownerEmail,
          fullName: ownerName,
          role: 'OWNER',
          warehouseId: null,
          passwordHash,
          isActive: true,
        });

        return { ownerEmail, createdOwner: true };
      },
      { handle },
    );
  } finally {
    try {
      if (migrationHandle) {
        await migrationHandle.close();
      }
    } finally {
      if (!externalHandle) {
        await handle.close();
      }
    }
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  bootstrapSystem()
    .then((res) => {
      console.log(
        `Bootstrap selesai (data migrasi dikosongkan). Akun OWNER: ${res.ownerEmail} (${res.createdOwner ? 'dibuat baru' : 'sudah ada'}).`,
      );
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
