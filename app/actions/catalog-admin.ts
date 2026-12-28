'use server';

import { and, eq, ne, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { withTenant } from '@/db';
import { auditLog, categories, products, stockMovements } from '@/db/schema';
import { requireActionContext } from '@/lib/auth-context';
import { userFacingErrorMessage } from '@/lib/error-message';
import { withIdempotency } from '@/lib/idempotency';
import { parseMoneyCents } from '@/lib/money-validation';
import { sanitizeProductImageUrl } from '@/lib/product-image';
import { isRedirectError } from '@/lib/router-errors';
import type { ActionResult } from '@/lib/action-result';

const PRODUCT_UNITS = ['unit', 'kg', 'gram', 'liter'] as const;
type ProductUnit = (typeof PRODUCT_UNITS)[number];

function readName(formData: FormData, field: string, label: string, maxLength = 120) {
  const value = String(formData.get(field) ?? '').trim();
  if (!value) throw new Error(`${label} es obligatorio`);
  if (value.length > maxLength) throw new Error(`${label} es demasiado largo`);
  return value;
}

function readId(formData: FormData, label: string) {
  const value = String(formData.get('id') ?? '').trim();
  if (!value) throw new Error(`${label} inválido`);
  return value;
}

function readOptionalId(formData: FormData, field: string) {
  const value = String(formData.get(field) ?? '').trim();
  if (!value || value === 'none') return null;
  return value;
}

function toCents(value: FormDataEntryValue | null, label: string) {
  return parseMoneyCents(value, { label });
}

function toQuantity(
  value: FormDataEntryValue | null,
  label: string,
  options: { allowNegative?: boolean } = {},
) {
  const raw = String(value ?? '').replace(',', '.').trim();
  const quantity = raw === '' ? 0 : Number(raw);
  if (!Number.isFinite(quantity)) throw new Error(`${label} inválida`);
  if (!options.allowNegative && quantity < 0) throw new Error(`${label} no puede ser negativa`);
  return Math.round(quantity * 1000) / 1000;
}

function readUnit(value: FormDataEntryValue | null): ProductUnit {
  const unit = String(value ?? 'unit');
  return (PRODUCT_UNITS as readonly string[]).includes(unit) ? (unit as ProductUnit) : 'unit';
}

function readReason(formData: FormData) {
  const reason = String(formData.get('reason') ?? '').trim();
  if (!reason) throw new Error('El motivo del ajuste es obligatorio');
  return reason.slice(0, 240);
}

async function requireTenant() {
  const ctx = await requireActionContext('catalog:manage');
  return { userId: ctx.user.id, tenantId: ctx.tenantId };
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export async function createCategory(formData: FormData): Promise<ActionResult> {
  const { userId, tenantId } = await requireTenant();
  const name = readName(formData, 'name', 'El nombre de la categoría', 80);

  await withTenant(tenantId, async (tx) => {
    const [duplicate] = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(eq(categories.tenantId, tenantId), sql`lower(${categories.name}) = lower(${name})`),
      )
      .limit(1);
    if (duplicate) throw new Error('Ya existe una categoría con ese nombre');

    const [positionRow] = await tx
      .select({ next: sql<number>`coalesce(max(${categories.position}), -1) + 1` })
      .from(categories)
      .where(eq(categories.tenantId, tenantId));

    const [created] = await tx
      .insert(categories)
      .values({ tenantId, name, position: Number(positionRow?.next ?? 0) })
      .returning({ id: categories.id });

    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: 'category.created',
      entity: 'category',
      entityId: created.id,
      metadata: { name },
    });
  });

  revalidatePath('/productos');
  return { ok: true, title: 'Categoría creada', description: name };
}

export async function renameCategory(formData: FormData): Promise<ActionResult> {
  const { userId, tenantId } = await requireTenant();
  const id = readId(formData, 'La categoría');
  const name = readName(formData, 'name', 'El nombre de la categoría', 80);

  await withTenant(tenantId, async (tx) => {
    const [current] = await tx
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(and(eq(categories.id, id), eq(categories.tenantId, tenantId)))
      .limit(1);
    if (!current) throw new Error('Categoría no encontrada');

    const [duplicate] = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(
          eq(categories.tenantId, tenantId),
          sql`lower(${categories.name}) = lower(${name})`,
          ne(categories.id, id),
        ),
      )
      .limit(1);
    if (duplicate) throw new Error('Ya existe una categoría con ese nombre');

    await tx
      .update(categories)
      .set({ name, updatedAt: new Date() })
      .where(and(eq(categories.id, id), eq(categories.tenantId, tenantId)));

    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: 'category.renamed',
      entity: 'category',
      entityId: id,
      metadata: { name, previousName: current.name },
    });
  });

  revalidatePath('/productos');
  return { ok: true, title: 'Categoría renombrada', description: name };
}

export async function deactivateCategory(formData: FormData): Promise<ActionResult> {
  const { userId, tenantId } = await requireTenant();
  const id = readId(formData, 'La categoría');

  await withTenant(tenantId, async (tx) => {
    const [current] = await tx
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(and(eq(categories.id, id), eq(categories.tenantId, tenantId)))
      .limit(1);
    if (!current) throw new Error('Categoría no encontrada');

    await tx
      .update(categories)
      .set({ active: false, updatedAt: new Date() })
      .where(and(eq(categories.id, id), eq(categories.tenantId, tenantId)));

    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: 'category.deactivated',
      entity: 'category',
      entityId: id,
      metadata: { name: current.name },
    });
  });

  revalidatePath('/productos');
  return { ok: true, title: 'Categoría dada de baja', description: 'Dejó de aparecer en el catálogo.' };
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export async function createProduct(formData: FormData): Promise<ActionResult> {
  const { userId, tenantId } = await requireTenant();
  const name = readName(formData, 'name', 'El nombre del producto');
  const barcode = String(formData.get('barcode') ?? '').trim() || null;
  if (barcode && barcode.length > 64) throw new Error('El código de barras es demasiado largo');
  const categoryId = readOptionalId(formData, 'categoryId');
  const purchasePriceCents = toCents(formData.get('purchasePrice'), 'El precio de compra');
  const salePriceCents = toCents(formData.get('salePrice'), 'El precio de venta');
  const stockQuantity = toQuantity(formData.get('quantity'), 'El stock');
  const unit = readUnit(formData.get('unit'));
  const quickSale = formData.get('quickSale') === 'on';
  const imageUrl = sanitizeProductImageUrl(formData.get('imageUrl'));

  await withTenant(tenantId, async (tx) => {
    if (barcode) {
      const [duplicate] = await tx
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.tenantId, tenantId), eq(products.barcode, barcode)))
        .limit(1);
      if (duplicate) throw new Error('Ya existe un producto con ese código de barras');
    }

    if (categoryId) {
      const [category] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.id, categoryId), eq(categories.tenantId, tenantId)))
        .limit(1);
      if (!category) throw new Error('Categoría inválida');
    }

    const [created] = await tx
      .insert(products)
      .values({
        tenantId,
        name,
        barcode,
        categoryId,
        purchasePriceCents,
        salePriceCents,
        stockQuantity: String(stockQuantity),
        unit,
        quickSale,
        imageUrl,
      })
      .returning({ id: products.id });

    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: 'product.created',
      entity: 'product',
      entityId: created.id,
      metadata: { name, stock: stockQuantity, salePriceCents, categoryId },
    });
  });

  revalidatePath('/productos');
  revalidatePath('/ventas');
  revalidatePath('/ventas/kiosco');
  return { ok: true, title: 'Producto agregado', description: `${name} ya está en el catálogo.` };
}

export async function updateProduct(formData: FormData): Promise<ActionResult> {
  const { userId, tenantId } = await requireTenant();
  const id = readId(formData, 'El producto');
  const name = readName(formData, 'name', 'El nombre del producto');
  const barcode = String(formData.get('barcode') ?? '').trim() || null;
  if (barcode && barcode.length > 64) throw new Error('El código de barras es demasiado largo');
  const categoryId = readOptionalId(formData, 'categoryId');
  const salePriceCents = toCents(formData.get('salePrice'), 'El precio de venta');
  const purchasePriceCents = toCents(formData.get('purchasePrice'), 'El precio de compra');
  const minStockQuantity = toQuantity(formData.get('minStock'), 'El stock mínimo');
  const unit = readUnit(formData.get('unit'));
  const quickSale = formData.get('quickSale') === 'on';
  const hasImageField = formData.has('imageUrl');
  const nextImageUrl = hasImageField ? sanitizeProductImageUrl(formData.get('imageUrl')) : undefined;

  await withTenant(tenantId, async (tx) => {
    const [current] = await tx
      .select()
      .from(products)
      .where(and(eq(products.id, id), eq(products.tenantId, tenantId)))
      .limit(1);
    if (!current) throw new Error('Producto no encontrado');

    if (barcode) {
      const [duplicate] = await tx
        .select({ id: products.id })
        .from(products)
        .where(
          and(
            eq(products.tenantId, tenantId),
            eq(products.barcode, barcode),
            ne(products.id, id),
          ),
        )
        .limit(1);
      if (duplicate) throw new Error('Ya existe un producto con ese código de barras');
    }

    if (categoryId) {
      const [category] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.id, categoryId), eq(categories.tenantId, tenantId)))
        .limit(1);
      if (!category) throw new Error('Categoría inválida');
    }

    const changed: string[] = [];
    if (current.name !== name) changed.push('Nombre');
    if ((current.barcode ?? null) !== barcode) changed.push('Código de barras');
    if (current.salePriceCents !== salePriceCents) changed.push('Precio de venta');
    if (current.purchasePriceCents !== purchasePriceCents) changed.push('Precio de compra');
    if ((current.categoryId ?? null) !== categoryId) changed.push('Categoría');
    if (current.unit !== unit) changed.push('Unidad');
    if (Number(current.minStockQuantity) !== minStockQuantity) changed.push('Stock mínimo');
    if (current.quickSale !== quickSale) changed.push('Venta rápida');
    if (hasImageField && (current.imageUrl ?? null) !== (nextImageUrl ?? null)) {
      changed.push('Imagen');
    }

    await tx
      .update(products)
      .set({
        name,
        barcode,
        categoryId,
        salePriceCents,
        purchasePriceCents,
        minStockQuantity: String(minStockQuantity),
        unit,
        quickSale,
        ...(hasImageField ? { imageUrl: nextImageUrl ?? null } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(products.id, id), eq(products.tenantId, tenantId)));

    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: 'product.updated',
      entity: 'product',
      entityId: id,
      metadata: { name, changed },
    });
  });

  revalidatePath('/productos');
  revalidatePath('/ventas');
  revalidatePath('/ventas/kiosco');
  return { ok: true, title: 'Cambios guardados', description: `${name} actualizado.` };
}

export async function adjustStock(formData: FormData): Promise<ActionResult> {
  const { userId, tenantId } = await requireTenant();
  const id = readId(formData, 'El producto');
  const mode = String(formData.get('mode') ?? 'delta');
  if (mode !== 'delta' && mode !== 'absolute') throw new Error('Modo de ajuste inválido');
  const quantity = toQuantity(formData.get('quantity'), 'La cantidad', {
    allowNegative: mode === 'delta',
  });
  const reason = readReason(formData);

  try {
    const { duplicate } = await withTenant(tenantId, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);
      return withIdempotency(
        tx,
        tenantId,
        'stock:adjust',
        formData.get('idempotencyKey'),
        async () => {
          const [current] = await tx
            .select()
            .from(products)
            .where(and(eq(products.id, id), eq(products.tenantId, tenantId)))
            .for('update')
            .limit(1);
          if (!current) throw new Error('Producto no encontrado');

          const currentStock = Number(current.stockQuantity);
          const target = mode === 'absolute' ? quantity : currentStock + quantity;
          if (target < 0) throw new Error('El stock no puede quedar negativo');
          const balance = Math.round(target * 1000) / 1000;
          const delta = Math.round((balance - currentStock) * 1000) / 1000;
          if (delta === 0) throw new Error('El ajuste no cambia el stock');

          await tx
            .update(products)
            .set({ stockQuantity: String(balance), updatedAt: new Date() })
            .where(and(eq(products.id, id), eq(products.tenantId, tenantId)));

          await tx.insert(stockMovements).values({
            tenantId,
            productId: id,
            type: 'adjustment',
            quantityDelta: String(delta),
            balanceAfter: String(balance),
            userId,
            reason,
          });

          await tx.insert(auditLog).values({
            tenantId,
            userId,
            action: 'product.stock_adjusted',
            entity: 'product',
            entityId: id,
            metadata: { name: current.name, delta, balance, reason },
          });

          return { ok: true as const, delta };
        },
      );
    });

    revalidatePath('/productos');
    revalidatePath('/ventas');
    return duplicate
      ? {
          ok: true,
          title: 'Ajuste ya registrado',
          description: 'Este ajuste ya se había aplicado; no se duplicó el stock.',
        }
      : { ok: true, title: 'Stock ajustado', description: 'El movimiento quedó registrado.' };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      title: 'No se pudo ajustar el stock',
      description: userFacingErrorMessage(error, 'Revisá la cantidad y el motivo.'),
    };
  }
}

export async function deactivateProduct(formData: FormData): Promise<ActionResult> {
  const { userId, tenantId } = await requireTenant();
  const id = readId(formData, 'El producto');

  await withTenant(tenantId, async (tx) => {
    const [current] = await tx
      .select({ id: products.id, name: products.name })
      .from(products)
      .where(and(eq(products.id, id), eq(products.tenantId, tenantId)))
      .limit(1);
    if (!current) throw new Error('Producto no encontrado');

    await tx
      .update(products)
      .set({ active: false, deletedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(products.id, id), eq(products.tenantId, tenantId)));

    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: 'product.deactivated',
      entity: 'product',
      entityId: id,
      metadata: { name: current.name },
    });
  });

  revalidatePath('/productos');
  return { ok: true, title: 'Producto dado de baja', description: 'Salió del catálogo; el historial se conserva.' };
}

