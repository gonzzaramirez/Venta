'use server';

import { revalidatePath } from 'next/cache';
import { requireActionContext } from '@/lib/auth-context';
import { userFacingErrorMessage } from '@/lib/error-message';
import {
  cancelPurchaseRecord,
  createPurchaseRecord,
  receivePurchaseItems,
  type ReceivePurchaseLineInput,
} from '@/lib/purchases';
import type { PurchaseItemInput } from '@/lib/purchases-validation';
import { formatARS } from '@/lib/format';
import { isRedirectError } from '@/lib/router-errors';
import type { ActionResult } from '@/lib/action-result';

export type CreatePurchaseResult =
  | {
      ok: true;
      purchaseNumber: number;
      totalCents: number;
      receivedTotalCents: number;
      paidCashCents: number;
      duplicated?: boolean;
    }
  | { ok: false; error: string };

function revalidatePurchaseSurfaces() {
  revalidatePath('/compras');
  revalidatePath('/productos');
  revalidatePath('/precios');
  revalidatePath('/caja');
  revalidatePath('/actividad');
  revalidatePath('/reportes');
  revalidatePath('/proveedores');
  revalidatePath('/', 'layout');
}

export async function createPurchase(formData: FormData): Promise<CreatePurchaseResult> {
  try {
    const ctx = await requireActionContext('suppliers:manage');

    const rawSupplierId = String(formData.get('supplierId') ?? '').trim();
    const supplierId = rawSupplierId && rawSupplierId !== 'none' ? rawSupplierId : null;
    const notes = String(formData.get('notes') ?? '').trim().slice(0, 240) || null;
    const updateCosts = formData.get('updateCosts') !== 'false';
    const payInCash = formData.get('payInCash') === 'true' || formData.get('payInCash') === 'on';
    const clientPurchaseId = String(formData.get('clientPurchaseId') ?? '').trim() || null;

    let rawItems: PurchaseItemInput[];
    try {
      rawItems = JSON.parse(String(formData.get('items') ?? '[]')) as PurchaseItemInput[];
    } catch {
      return { ok: false, error: 'Los ítems de la compra tienen formato inválido.' };
    }

    const result = await createPurchaseRecord({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      supplierId,
      notes,
      updateCosts,
      items: rawItems,
      payInCash,
      clientPurchaseId,
    });

    revalidatePurchaseSurfaces();
    return {
      ok: true,
      purchaseNumber: result.purchaseNumber,
      totalCents: result.totalCents,
      receivedTotalCents: result.receivedTotalCents,
      paidCashCents: result.paidCashCents,
      duplicated: result.duplicated,
    };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      error: userFacingErrorMessage(error, 'No se pudo registrar la compra.'),
    };
  }
}

export async function receivePurchaseAction(formData: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireActionContext('suppliers:manage');
    const purchaseId = String(formData.get('purchaseId') ?? '').trim();
    const payInCash =
      formData.get('payInCash') === 'true' || formData.get('payInCash') === 'on';
    const idempotencyKey = String(formData.get('idempotencyKey') ?? '').trim() || null;

    let items: ReceivePurchaseLineInput[];
    try {
      items = JSON.parse(String(formData.get('items') ?? '[]')) as ReceivePurchaseLineInput[];
    } catch {
      throw new Error('Los ítems a recibir tienen formato inválido.');
    }

    const result = await receivePurchaseItems({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      purchaseId,
      items,
      payInCash,
      idempotencyKey,
    });

    revalidatePurchaseSurfaces();
    if (result.duplicate) {
      return {
        ok: true,
        title: 'Recepción ya registrada',
        description: 'Esta recepción ya se había guardado; no se duplicó el stock.',
      };
    }
    return {
      ok: true,
      title: result.fullyReceived ? 'Recepción completa' : 'Recepción parcial registrada',
      description: `${formatARS(result.receivedTotalCents)} ingresados al stock${
        result.paidCashCents > 0 ? ` · Pagados ${formatARS(result.paidCashCents)} desde caja` : ''
      }.`,
    };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      title: 'No se pudo registrar la recepción',
      description: userFacingErrorMessage(error, 'Revisá las cantidades e intentá de nuevo.'),
    };
  }
}

export async function cancelPurchaseAction(formData: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireActionContext('suppliers:manage');
    const purchaseId = String(formData.get('purchaseId') ?? '').trim();
    const reason = String(formData.get('reason') ?? '').trim();

    const result = await cancelPurchaseRecord({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      purchaseId,
      reason,
    });

    revalidatePurchaseSurfaces();
    return {
      ok: true,
      title: `Compra #${result.number} anulada`,
      description: `${result.reversedProducts} productos revertidos${
        result.revertedCashCents > 0
          ? ` · Se reintegraron ${formatARS(result.revertedCashCents)} a caja`
          : ''
      }.`,
    };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      title: 'No se pudo anular la compra',
      description: userFacingErrorMessage(error, 'No se pudo anular la compra. Reintentá.'),
    };
  }
}
