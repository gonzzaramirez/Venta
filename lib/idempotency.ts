import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { processedRequests } from '@/db/schema';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const KEY_PATTERN = /^[A-Za-z0-9_-]{8,80}$/;

/**
 * Normaliza una clave idempotente provista por el cliente.
 * Devuelve null si no se envió (las operaciones viejas sin clave siguen funcionando).
 */
export function normalizeIdempotencyKey(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!text) return null;
  if (!KEY_PATTERN.test(text)) {
    throw new Error('La clave de idempotencia tiene un formato inválido.');
  }
  return text.toLowerCase();
}

/**
 * Ejecuta `work` una sola vez por (tenant, scope, requestId).
 * Debe llamarse dentro de una transacción con `pg_advisory_xact_lock(hashtext(tenantId))`
 * tomado previamente (o tolerando espera de inserción concurrente).
 *
 * - Primer intento: inserta el reclamo en `processed_requests`, ejecuta `work` y guarda el resultado
 *   en la misma transacción (commit atómico del efecto y de la marca de procesado).
 * - Reintento con la misma clave: no ejecuta `work` y devuelve el resultado original guardado.
 */
export async function withIdempotency<T extends object>(
  tx: Tx,
  tenantId: string,
  scope: string,
  rawKey: unknown,
  work: () => Promise<T>,
): Promise<{ result: T; duplicate: boolean }> {
  const requestId = normalizeIdempotencyKey(rawKey);
  if (!requestId) {
    return { result: await work(), duplicate: false };
  }

  const inserted = await tx
    .insert(processedRequests)
    .values({ tenantId, scope, requestId })
    .onConflictDoNothing()
    .returning({ id: processedRequests.id });

  if (inserted.length === 0) {
    const [existing] = await tx
      .select({ result: processedRequests.result })
      .from(processedRequests)
      .where(
        and(
          eq(processedRequests.tenantId, tenantId),
          eq(processedRequests.scope, scope),
          eq(processedRequests.requestId, requestId),
        ),
      )
      .limit(1);

    if (!existing || existing.result === null || existing.result === undefined) {
      throw new Error('Hay una operación idéntica en curso. Esperá unos segundos y reintentá.');
    }
    return { result: existing.result as T, duplicate: true };
  }

  const result = await work();
  await tx
    .update(processedRequests)
    .set({ result: result as Record<string, unknown> })
    .where(eq(processedRequests.id, inserted[0].id));

  return { result, duplicate: false };
}
