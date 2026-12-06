import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { relations } from './relations';

const connectionString = process.env.DATABASE_URL;

if (!connectionString && process.env.NEXT_PHASE !== 'phase-production-build') {
  throw new Error('DATABASE_URL is not set');
}

const pool = new Pool({ connectionString });

export const db = drizzle({ client: pool, relations });

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Runs work inside a transaction with the tenant context set transaction-locally.
 * RLS filters every tenant-scoped table even if a query forgets its tenant_id filter.
 * set_config(..., true) is safe with transaction-mode poolers such as PgBouncer.
 */
export async function withTenant<T>(tenantId: string, work: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
    return work(tx);
  });
}
