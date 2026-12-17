import { randomUUID } from 'node:crypto';
import {
  and,
  authLoginRateLimits,
  auditLog,
  bootstrapSystem,
  createDbConnection,
  eq,
  hashPassword,
  idempotencyKeys,
  runMigrations,
  users,
  warehouses,
  withScopedTx,
  withSystemTx,
  type DbConnectionHandle,
} from '@hanyym/db';
import type { SessionScope } from '@hanyym/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createRequestFingerprint,
  runIdempotentMutation,
} from '../../apps/web/src/server/http.js';
import {
  recordLoginSuccess,
  reserveLoginAttempt,
} from '../../apps/web/src/server/auth.js';
import { seedDemoData } from '../../packages/db/src/seed-demo.js';

describe('Authentication rate limits and idempotency claims', () => {
  let handle: DbConnectionHandle;
  let scope: SessionScope;
  let otherUserId: string;
  let warehouseId: string;

  beforeAll(async () => {
    handle = await createDbConnection('pglite://:memory:');
    await runMigrations('up', { handle });
    await withSystemTx(
      async (tx) => {
        const [warehouse] = await tx
          .insert(warehouses)
          .values({
            code: 'IDEM',
            name: 'Idempotency Test',
            city: 'Test City',
          })
          .returning({ id: warehouses.id });
        warehouseId = warehouse!.id;
        const [owner] = await tx
          .insert(users)
          .values({
            email: 'auth-idempotency-test@hanyym.test',
            fullName: 'Auth Idempotency Test',
            role: 'OWNER',
            warehouseId: null,
            passwordHash: await hashPassword('TestPass#123'),
          })
          .returning({ id: users.id });
        const [otherUser] = await tx
          .insert(users)
          .values({
            email: 'auth-idempotency-other@hanyym.test',
            fullName: 'Other Test User',
            role: 'ADMIN',
            warehouseId,
            passwordHash: await hashPassword('TestPass#123'),
          })
          .returning({ id: users.id });
        otherUserId = otherUser!.id;
        scope = {
          userId: owner!.id,
          role: 'OWNER',
          warehouseId: null,
          partnerTeamId: null,
        };
      },
      { handle },
    );
  });

  afterAll(async () => {
    await handle.close();
  });

  it('reserves login attempts atomically by account even if IP values differ', async () => {
    const email = 'rate-limit-account@hanyym.test';
    const attempts = await Promise.allSettled(
      Array.from({ length: 8 }, (_, index) =>
        reserveLoginAttempt(`198.51.100.${index + 1}`, email, { handle }),
      ),
    );
    const fulfilled = attempts.filter((result) => result.status === 'fulfilled');
    const rejected = attempts.filter((result) => result.status === 'rejected');

    expect(fulfilled).toHaveLength(5);
    expect(rejected).toHaveLength(3);
    expect(rejected.every((result) => result.reason?.code === 'LOGIN_RATE_LIMITED')).toBe(true);

    await recordLoginSuccess('198.51.100.5', email, { handle });
    await expect(
      reserveLoginAttempt('203.0.113.10', email, { handle }),
    ).resolves.toBeUndefined();
  });

  it('limits a source IP across distinct accounts', async () => {
    const ip = '203.0.113.77';
    for (let index = 0; index < 30; index += 1) {
      await reserveLoginAttempt(ip, `spray-${index}@hanyym.test`, { handle });
    }
    await expect(
      reserveLoginAttempt(ip, 'spray-final@hanyym.test', { handle }),
    ).rejects.toMatchObject({ code: 'LOGIN_RATE_LIMITED', statusCode: 429 });
  });

  it('does not place all users in one shared IP bucket when no trusted proxy IP is available', async () => {
    for (let index = 0; index < 35; index += 1) {
      await reserveLoginAttempt('', `no-ip-${index}@hanyym.test`, { handle });
    }

    const email = 'no-ip-same-account@hanyym.test';
    for (let index = 0; index < 5; index += 1) {
      await reserveLoginAttempt('', email, { handle });
    }
    await expect(reserveLoginAttempt('', email, { handle })).rejects.toMatchObject({
      code: 'LOGIN_RATE_LIMITED',
      statusCode: 429,
    });
  });

  it('keeps authentication throttle rows hidden from scoped application sessions', async () => {
    const email = 'private-throttle@hanyym.test';
    const ip = '198.51.100.240';
    await reserveLoginAttempt(ip, email, { handle });

    const visibleRows = await withScopedTx(
      { ...scope, role: 'ADMIN', warehouseId },
      async (tx) =>
        tx
          .select()
          .from(authLoginRateLimits),
      { handle },
    );
    expect(visibleRows).toEqual([]);
  });

  it('refuses to create the first production OWNER with the development demo password', async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    const previousBootstrapPassword = process.env.BOOTSTRAP_OWNER_PASSWORD;
    process.env.NODE_ENV = 'production';
    delete process.env.BOOTSTRAP_OWNER_PASSWORD;
    try {
      await expect(
        bootstrapSystem({
          handle,
          ownerEmail: 'missing-production-owner@hanyym.test',
        }),
      ).rejects.toThrow(/BOOTSTRAP_OWNER_PASSWORD/);
    } finally {
      if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNodeEnv;
      if (previousBootstrapPassword === undefined) {
        delete process.env.BOOTSTRAP_OWNER_PASSWORD;
      } else {
        process.env.BOOTSTRAP_OWNER_PASSWORD = previousBootstrapPassword;
      }
    }
  });

  it('requires a separate migration connection to the same database in production', async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    const previousDatabaseUrl = process.env.DATABASE_URL;
    const previousMigrationUrl = process.env.MIGRATION_DATABASE_URL;
    process.env.NODE_ENV = 'production';
    process.env.DATABASE_URL = 'postgresql://app:app-secret@db.internal:5432/hanyym';
    delete process.env.MIGRATION_DATABASE_URL;
    try {
      await expect(bootstrapSystem()).rejects.toThrow(/MIGRATION_DATABASE_URL wajib/);

      process.env.MIGRATION_DATABASE_URL =
        'postgresql://admin:admin-secret@db.internal:5432/another-database';
      await expect(bootstrapSystem()).rejects.toThrow(/database yang sama/);

      process.env.MIGRATION_DATABASE_URL =
        'postgresql://app:app-secret@db.internal:5432/hanyym?application_name=migrations';
      await expect(bootstrapSystem()).rejects.toThrow(/role database DDL terpisah/);
    } finally {
      if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNodeEnv;
      if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousDatabaseUrl;
      if (previousMigrationUrl === undefined) delete process.env.MIGRATION_DATABASE_URL;
      else process.env.MIGRATION_DATABASE_URL = previousMigrationUrl;
    }
  });

  it('disables fixed-credential demo seeding in production', async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await expect(seedDemoData()).rejects.toThrow(/dinonaktifkan di production/);
    } finally {
      if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNodeEnv;
    }
  });

  it('commits the mutation and response atomically, replays the response, and rejects payload changes', async () => {
    const key = `test-${randomUUID()}`;
    const request = { amount: 125000, note: 'uji' };
    const requestHash = createRequestFingerprint(request);
    expect(createRequestFingerprint({ note: 'uji', amount: 125000 })).toBe(requestHash);
    let executions = 0;

    const results = await Promise.all([
      runIdempotentMutation(
        scope,
        'POST:/api/test-idempotency',
        key,
        requestHash,
        async () => {
          executions += 1;
          return { saved: true, amount: 125000n };
        },
        201,
        { handle },
      ),
      runIdempotentMutation(
        scope,
        'POST:/api/test-idempotency',
        key,
        requestHash,
        async () => {
          executions += 1;
          return { saved: true, amount: 125000n };
        },
        201,
        { handle },
      ),
    ]);
    expect(results.filter((result) => result.cached)).toHaveLength(1);
    expect(results.filter((result) => !result.cached)).toHaveLength(1);
    expect(results[0]?.body).toEqual({ saved: true, amount: '125000' });
    expect(executions).toBe(1);

    const otherScope: SessionScope = {
      userId: otherUserId,
      role: 'ADMIN',
      warehouseId,
      partnerTeamId: null,
    };
    const otherActorResult = await runIdempotentMutation(
      otherScope,
      'POST:/api/test-idempotency',
      key,
      requestHash,
      async () => ({ saved: 'other actor' }),
      201,
      { handle },
    );
    expect(otherActorResult.cached).toBe(false);
    expect(otherActorResult.body).toEqual({ saved: 'other actor' });

    const cached = await runIdempotentMutation(
      scope,
      'POST:/api/test-idempotency',
      key,
      requestHash,
      async () => {
        executions += 1;
        return { saved: false };
      },
      201,
      { handle },
    );
    expect(cached.cached).toBe(true);
    expect(cached.body).toEqual(results[0]?.body);

    await expect(
      runIdempotentMutation(
        scope,
        'POST:/api/test-idempotency',
        key,
        createRequestFingerprint({ amount: 900, note: 'different' }),
        async () => ({ saved: true }),
        201,
        { handle },
      ),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED', statusCode: 409 });
    expect(executions).toBe(1);
  });

  it('rolls back both the business mutation and idempotency claim on failure', async () => {
    const key = `rollback-${randomUUID()}`;
    const auditEntityId = randomUUID();
    const requestHash = createRequestFingerprint({ auditEntityId });

    await expect(
      runIdempotentMutation(
        scope,
        'POST:/api/test-rollback',
        key,
        requestHash,
        async () => {
          await withScopedTx(
            scope,
            async (tx) => {
              await tx.insert(auditLog).values({
                actorId: scope.userId,
                actorRole: 'OWNER',
                warehouseId: null,
                entity: 'idempotency_test',
                entityId: auditEntityId,
                action: 'SHOULD_ROLL_BACK',
              });
            },
          );
          throw new Error('simulated mutation failure');
        },
        201,
        { handle },
      ),
    ).rejects.toThrow('simulated mutation failure');

    const persisted = await withScopedTx(
      scope,
      async (tx) => {
        const [audit] = await tx
          .select()
          .from(auditLog)
          .where(eq(auditLog.entityId, auditEntityId))
          .limit(1);
        const [claim] = await tx
          .select()
          .from(idempotencyKeys)
          .where(
            and(
              eq(idempotencyKeys.actorId, scope.userId),
              eq(idempotencyKeys.endpoint, 'POST:/api/test-rollback'),
              eq(idempotencyKeys.key, key),
            ),
          )
          .limit(1);
        return { audit, claim };
      },
      { handle },
    );
    expect(persisted.audit).toBeUndefined();
    expect(persisted.claim).toBeUndefined();

    const retry = await runIdempotentMutation(
      scope,
      'POST:/api/test-rollback',
      key,
      requestHash,
      async () => ({ recovered: true }),
      201,
      { handle },
    );
    expect(retry.cached).toBe(false);
    expect(retry.body).toEqual({ recovered: true });
  });
});
