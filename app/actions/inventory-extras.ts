'use server';

import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { withTenant } from '@/db';
import { userFacingErrorMessage } from '@/lib/error-message';
import { withIdempotency } from '@/lib/idempotency';
import { isRedirectError } from '@/lib/router-errors';
import type { ActionResult } from '@/lib/action-result';
import {
  auditLog,
  productBatches,
  productPresentations,
  products,
  stockMovements,
} from '@/db/schema';
import { requireActionContext } from '@/lib/auth-context';
import { roundQuantity } from '@/lib/sales-validation';

function parsePositiveNumber(raw: FormDataEntryValue | null, label: string) {
  const num = Number(String(raw ?? '').replace(',', '.').trim());
  if (!Number.isFinite(num) || num <= 0) throw new Error(`${label} debe ser mayor a cero`);
  return num;
}

function parseCents(raw: FormDataEntryValue | null, label: string) {
  const text = String(raw ?? '0').replace(',', '.').trim();
  const num = text === '' ? 0 : Number(text);
  if (!Number.isFinite(num) || num < 0) throw new Error(`${label} inválido`);
  return Math.round(num * 100);
}

export async function addProductBatch(formData: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireActionContext('catalog:manage');
    const productId = String(formData.get('productId') ?? '').trim();
    const batchCode = String(formData.get('batchCode') ?? '').trim().slice(0, 64);
    const rawExpires = String(formData.get('expiresAt') ?? '').trim();
    const quantity = roundQuantity(parsePositiveNumber(formData.get('quantity'), 'La cantidad'));
    const unitCostCents = parseCents(formData.get('unitCost'), 'El costo unitario');

    if (!productId) throw new Error('Producto inválido');
    if (!batchCode) throw new Error('Indicá el código o número de lote');

    const expiresAt = rawExpires ? new Date(`${rawExpires}T23:59:59Z`) : null;
    if (expiresAt && Number.isNaN(expiresAt.getTime())) {
      throw new Error('Fecha de vencimiento inválida');
    }

    const { duplicate } = await withTenant(ctx.tenantId, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ctx.tenantId}))`);
      return withIdempotency(
        tx,
        ctx.tenantId,
        'stock:add-batch',
        formData.get('idempotencyKey'),
        async () => {
          const [product] = await tx
            .select()
            .from(products)
            .where(and(eq(products.id, productId), eq(products.tenantId, ctx.tenantId)))
            .for('update')
            .limit(1);
          if (!product) throw new Error('Producto no encontrado');

          const [created] = await tx
            .insert(productBatches)
            .values({
              tenantId: ctx.tenantId,
              productId,
              batchCode,
              expiresAt,
              quantity: String(quantity),
              unitCostCents,
            })
            .returning({ id: productBatches.id });

          const nextStock = roundQuantity(Number(product.stockQuantity) + quantity);
          await tx
            .update(products)
            .set({ stockQuantity: String(nextStock), updatedAt: new Date() })
            .where(and(eq(products.id, productId), eq(products.tenantId, ctx.tenantId)));

          await tx.insert(stockMovements).values({
            tenantId: ctx.tenantId,
            productId,
            userId: ctx.user.id,
            type: 'purchase',
            quantityDelta: String(quantity),
            balanceAfter: String(nextStock),
            reason: `Ingreso lote ${batchCode}${rawExpires ? ` (vto. ${rawExpires})` : ''}`,
          });

          await tx.insert(auditLog).values({
            tenantId: ctx.tenantId,
            userId: ctx.user.id,
            action: 'product.stock_adjusted',
            entity: 'product',
            entityId: productId,
            metadata: {
              name: product.name,
              delta: quantity,
              balance: nextStock,
              reason: `Lote ${batchCode}`,
              batchId: created.id,
            },
          });

          return { batchId: created.id };
        },
      );
    });

    revalidatePath('/productos');
    revalidatePath('/ventas');
    revalidatePath('/actividad');
    return {
      ok: true,
      title: duplicate ? 'Lote ya registrado' : 'Lote cargado',
      description: duplicate
        ? 'Este lote ya se había ingresado; no se duplicó el stock.'
        : `Se sumaron ${quantity} unidades del lote ${batchCode}.`,
    };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      title: 'No se pudo cargar el lote',
      description: userFacingErrorMessage(error, 'Revisá los datos del lote e intentá de nuevo.'),
    };
  }
}

export async function updateProductBatchStrategy(formData: FormData) {
  const ctx = await requireActionContext('catalog:manage');
  const productId = String(formData.get('productId') ?? '').trim();
  const strategy = String(formData.get('strategy') ?? 'fefo') === 'fifo' ? 'fifo' : 'fefo';
  if (!productId) throw new Error('Producto inválido');

  await withTenant(ctx.tenantId, (tx) =>
    tx
      .update(products)
      .set({ batchStrategy: strategy, updatedAt: new Date() })
      .where(and(eq(products.id, productId), eq(products.tenantId, ctx.tenantId))),
  );

  revalidatePath('/productos');
}

export async function createPresentation(formData: FormData) {
  const ctx = await requireActionContext('catalog:manage');
  const productId = String(formData.get('productId') ?? '').trim();
  const name = String(formData.get('name') ?? '').trim().slice(0, 80);
  const barcode = String(formData.get('barcode') ?? '').trim().slice(0, 64) || null;
  const unitsPerPack = roundQuantity(
    parsePositiveNumber(formData.get('unitsPerPack'), 'Unidades por pack'),
  );
  const salePriceCents = parseCents(formData.get('salePrice'), 'Precio del pack');

  if (!productId) throw new Error('Producto inválido');
  if (!name) throw new Error('Indicá el nombre del pack (ej. Pack x6)');

  await withTenant(ctx.tenantId, async (tx) => {
    const [product] = await tx
      .select({ id: products.id, name: products.name })
      .from(products)
      .where(and(eq(products.id, productId), eq(products.tenantId, ctx.tenantId)))
      .limit(1);
    if (!product) throw new Error('Producto no encontrado');

    if (barcode) {
      const [dup] = await tx
        .select({ id: productPresentations.id })
        .from(productPresentations)
        .where(
          and(
            eq(productPresentations.tenantId, ctx.tenantId),
            eq(productPresentations.barcode, barcode),
          ),
        )
        .limit(1);
      if (dup) throw new Error('Ya existe un pack con ese código de barras');
    }

    await tx.insert(productPresentations).values({
      tenantId: ctx.tenantId,
      productId,
      name,
      barcode,
      unitsPerPack: String(unitsPerPack),
      salePriceCents,
    });
  });

  revalidatePath('/productos');
  revalidatePath('/ventas');
  revalidatePath('/ventas/kiosco');
}

export async function deactivatePresentation(formData: FormData) {
  const ctx = await requireActionContext('catalog:manage');
  const id = String(formData.get('id') ?? '').trim();
  if (!id) throw new Error('Presentación inválida');

  await withTenant(ctx.tenantId, (tx) =>
    tx
      .update(productPresentations)
      .set({ active: false, updatedAt: new Date() })
      .where(
        and(eq(productPresentations.id, id), eq(productPresentations.tenantId, ctx.tenantId)),
      ),
  );

  revalidatePath('/productos');
  revalidatePath('/ventas');
  revalidatePath('/ventas/kiosco');
}
