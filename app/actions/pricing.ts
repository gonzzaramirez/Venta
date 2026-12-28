'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { withTenant } from '@/db';
import { pricingRules } from '@/db/schema';
import { requireActionContext } from '@/lib/auth-context';
import { userFacingErrorMessage } from '@/lib/error-message';
import { parseMoneyCents } from '@/lib/money-validation';
import {
  applyBulkPriceChangeRecord,
  applyPricingRuleRecord,
  undoPriceBatchRecord,
  updateProductPriceInlineRecord,
} from '@/lib/pricing-ops';
import type { PricingScopeType, RoundingMode } from '@/lib/pricing';
import { isRedirectError } from '@/lib/router-errors';

const ROUNDING_MODES: ReadonlySet<RoundingMode> = new Set([
  'none',
  'unit',
  'ends_90',
  'ends_99',
  'nearest_50',
  'nearest_100',
]);

function readRounding(value: FormDataEntryValue | null): RoundingMode {
  const raw = String(value ?? 'unit') as RoundingMode;
  return ROUNDING_MODES.has(raw) ? raw : 'unit';
}

function toCents(value: FormDataEntryValue | null, label: string) {
  return parseMoneyCents(value, { label });
}

function revalidatePriceSurfaces() {
  revalidatePath('/precios');
  revalidatePath('/productos');
  revalidatePath('/ventas');
  revalidatePath('/ventas/kiosco');
  revalidatePath('/actividad');
  revalidatePath('/', 'layout');
}

export async function updateProductPriceInline(formData: FormData): Promise<{
  ok: boolean;
  error?: string;
}> {
  try {
    const ctx = await requireActionContext('catalog:manage');
    const productId = String(formData.get('productId') ?? '').trim();
    if (!productId) return { ok: false, error: 'Producto inválido.' };

    const purchasePriceCents = toCents(formData.get('purchasePrice'), 'Costo');
    const salePriceCents = toCents(formData.get('salePrice'), 'Precio de venta');

    await updateProductPriceInlineRecord({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      productId,
      purchasePriceCents,
      salePriceCents,
    });

    revalidatePriceSurfaces();
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      error: userFacingErrorMessage(error, 'No se pudo actualizar el precio.'),
    };
  }
}

export async function applyBulkPriceChange(formData: FormData): Promise<{
  ok: boolean;
  changedCount?: number;
  packCount?: number;
  error?: string;
}> {
  try {
    const ctx = await requireActionContext('catalog:manage');
    const rawScope = String(formData.get('scopeType') ?? 'all');
    const scopeType: PricingScopeType =
      rawScope === 'category' || rawScope === 'supplier' ? rawScope : 'all';
    const scopeId = String(formData.get('scopeId') ?? '').trim() || null;
    if (scopeType !== 'all' && !scopeId) {
      return { ok: false, error: 'Elegí una categoría o proveedor para el ajuste.' };
    }
    const target = String(formData.get('target') ?? 'cost') === 'sale' ? 'sale' : 'cost';
    const direction = String(formData.get('direction') ?? 'up') === 'down' ? -1 : 1;
    const rawPercent = Number(String(formData.get('percent') ?? '0').replace(',', '.').trim());
    const keepMargin =
      formData.get('keepMargin') === 'true' || formData.get('keepMargin') === 'on';
    const roundingMode = readRounding(formData.get('roundingMode'));
    const scopeLabel = String(formData.get('scopeLabel') ?? 'Todo el catálogo').trim().slice(0, 120);

    if (!Number.isFinite(rawPercent) || rawPercent <= 0 || rawPercent > 500) {
      return { ok: false, error: 'Ingresá un porcentaje válido (entre 0,1% y 500%).' };
    }

    const result = await applyBulkPriceChangeRecord({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      scopeType,
      scopeId,
      target,
      percent: direction * rawPercent,
      keepMargin,
      roundingMode,
      scopeLabel,
      idempotencyKey: String(formData.get('idempotencyKey') ?? ''),
    });

    revalidatePriceSurfaces();
    return { ok: true, ...result };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      error: userFacingErrorMessage(error, 'No se pudo aplicar el ajuste masivo.'),
    };
  }
}

export async function undoPriceBatch(formData: FormData): Promise<{
  ok: boolean;
  revertedCount?: number;
  packRevertedCount?: number;
  skippedCount?: number;
  error?: string;
}> {
  try {
    const ctx = await requireActionContext('catalog:manage');
    const batchId = String(formData.get('batchId') ?? '').trim();
    if (!batchId) return { ok: false, error: 'Tanda inválida.' };

    const result = await undoPriceBatchRecord({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      batchId,
    });

    revalidatePriceSurfaces();
    return { ok: true, ...result };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      error: userFacingErrorMessage(error, 'No se pudo deshacer la tanda.'),
    };
  }
}

export async function upsertPricingRule(formData: FormData) {
  const ctx = await requireActionContext('catalog:manage');
  const rawScopeType = String(formData.get('scopeType') ?? 'category');
  const scopeType: PricingScopeType =
    rawScopeType === 'all' || rawScopeType === 'supplier' ? rawScopeType : 'category';
  const scopeId = scopeType === 'all' ? null : String(formData.get('scopeId') ?? '').trim() || null;
  if (scopeType !== 'all' && !scopeId) {
    throw new Error('Seleccioná una categoría o proveedor para la regla');
  }

  const markup = Number(String(formData.get('markupPercent') ?? '0').replace(',', '.').trim());
  if (!Number.isFinite(markup) || markup < 0 || markup > 1000) {
    throw new Error('Porcentaje de ganancia inválido');
  }
  const roundingMode = readRounding(formData.get('roundingMode'));

  await withTenant(ctx.tenantId, async (tx) => {
    const existingCondition =
      scopeType === 'all'
        ? and(eq(pricingRules.tenantId, ctx.tenantId), eq(pricingRules.scopeType, 'all'))
        : and(
            eq(pricingRules.tenantId, ctx.tenantId),
            eq(pricingRules.scopeType, scopeType),
            eq(pricingRules.scopeId, scopeId!),
          );

    const [existing] = await tx.select().from(pricingRules).where(existingCondition).limit(1);

    if (existing) {
      await tx
        .update(pricingRules)
        .set({
          markupPercent: markup.toFixed(2),
          roundingMode,
          updatedAt: new Date(),
        })
        .where(and(eq(pricingRules.id, existing.id), eq(pricingRules.tenantId, ctx.tenantId)));
    } else {
      await tx.insert(pricingRules).values({
        tenantId: ctx.tenantId,
        scopeType,
        scopeId,
        markupPercent: markup.toFixed(2),
        roundingMode,
      });
    }
  });

  revalidatePath('/precios');
}

export async function deletePricingRule(formData: FormData) {
  const ctx = await requireActionContext('catalog:manage');
  const id = String(formData.get('id') ?? '').trim();
  if (!id) throw new Error('Regla inválida');

  await withTenant(ctx.tenantId, (tx) =>
    tx
      .delete(pricingRules)
      .where(and(eq(pricingRules.id, id), eq(pricingRules.tenantId, ctx.tenantId))),
  );
  revalidatePath('/precios');
}

export async function applyPricingRuleAction(formData: FormData): Promise<{
  ok: boolean;
  changedCount?: number;
  packCount?: number;
  error?: string;
}> {
  try {
    const ctx = await requireActionContext('catalog:manage');
    const ruleId = String(formData.get('ruleId') ?? '').trim();
    const label = String(formData.get('label') ?? 'Regla de ganancia').trim();
    if (!ruleId) return { ok: false, error: 'Regla inválida.' };

    const result = await applyPricingRuleRecord({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      ruleId,
      label,
      idempotencyKey: String(formData.get('idempotencyKey') ?? ''),
    });

    revalidatePriceSurfaces();
    return { ok: true, ...result };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      error: userFacingErrorMessage(error, 'No se pudo aplicar la regla.'),
    };
  }
}
