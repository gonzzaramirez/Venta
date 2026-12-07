'use client';

import type { PosProduct } from '@/lib/pos';
import type { CartItem, PaymentMethod } from '@/lib/sales-validation';

export type OfflineQueuedSale = {
  clientSaleId: string;
  tenantId: string;
  createdAt: string;
  items: CartItem[];
  method: PaymentMethod;
  discountCents: number;
  totalCents: number;
  cashReceivedCents: number | null;
};

const DB_NAME = 'venta_pos_offline_v1';
const DB_VERSION = 1;
const STORE_PRODUCTS = 'products';
const STORE_QUEUE = 'sales_queue';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PRODUCTS)) {
        db.createObjectStore(STORE_PRODUCTS, { keyPath: 'tenantId' });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        const store = db.createObjectStore(STORE_QUEUE, { keyPath: 'clientSaleId' });
        store.createIndex('by_tenant', 'tenantId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('No se pudo abrir IndexedDB'));
  });
}

export async function cacheTenantProducts(tenantId: string, products: PosProduct[]) {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PRODUCTS, 'readwrite');
      tx.objectStore(STORE_PRODUCTS).put({
        tenantId,
        updatedAt: new Date().toISOString(),
        products,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal: cache is best-effort.
  }
}

export async function loadCachedTenantProducts(tenantId: string): Promise<PosProduct[]> {
  try {
    const db = await openDb();
    const record = await new Promise<{ products?: PosProduct[] } | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_PRODUCTS, 'readonly');
      const req = tx.objectStore(STORE_PRODUCTS).get(tenantId);
      req.onsuccess = () => resolve(req.result as { products?: PosProduct[] } | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return Array.isArray(record?.products) ? record.products : [];
  } catch {
    return [];
  }
}

export async function enqueueOfflineSale(sale: OfflineQueuedSale) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).put(sale);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listOfflineSales(tenantId: string): Promise<OfflineQueuedSale[]> {
  try {
    const db = await openDb();
    const rows = await new Promise<OfflineQueuedSale[]>((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readonly');
      const index = tx.objectStore(STORE_QUEUE).index('by_tenant');
      const req = index.getAll(tenantId);
      req.onsuccess = () => resolve((req.result as OfflineQueuedSale[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export async function removeOfflineSales(clientSaleIds: string[]) {
  if (clientSaleIds.length === 0) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    const store = tx.objectStore(STORE_QUEUE);
    for (const id of clientSaleIds) {
      store.delete(id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function syncOfflineSales(tenantId: string): Promise<{
  synced: number;
  failed: number;
}> {
  const pending = await listOfflineSales(tenantId);
  if (pending.length === 0) return { synced: 0, failed: 0 };

  const response = await fetch('/api/sales/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sales: pending.map((sale) => ({
        clientSaleId: sale.clientSaleId,
        items: sale.items,
        method: sale.method,
        discountCents: sale.discountCents,
        cashReceivedCents: sale.cashReceivedCents,
      })),
    }),
  });

  if (!response.ok) {
    return { synced: 0, failed: pending.length };
  }

  const data = (await response.json()) as {
    results?: Array<{ clientSaleId: string; ok: boolean }>;
  };
  const okIds = (data.results ?? []).filter((r) => r.ok).map((r) => r.clientSaleId);
  await removeOfflineSales(okIds);
  return { synced: okIds.length, failed: pending.length - okIds.length };
}
