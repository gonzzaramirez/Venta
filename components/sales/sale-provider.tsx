'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import { CloudOff, RefreshCw } from 'lucide-react';
import {
  cacheTenantProducts,
  listOfflineSales,
  loadCachedTenantProducts,
  syncOfflineSales,
} from '@/components/sales/offline-queue';
import { SaleDialog } from '@/components/sales/sale-dialog';
import { Button } from '@/components/ui/button';
import { gooeyToast } from '@/components/ui/goey-toaster';
import type { PosProduct } from '@/lib/pos';

type SaleContextValue = {
  tenantId: string;
  openSale: () => void;
  isOffline: boolean;
  pendingOfflineCount: number;
  refreshOfflineQueue: () => Promise<void>;
  syncNow: () => Promise<void>;
};

const SaleContext = createContext<SaleContextValue | null>(null);

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function getClientOfflineSnapshot() {
  return typeof navigator !== 'undefined' ? !navigator.onLine : false;
}

function getServerOfflineSnapshot() {
  return false;
}

export function useSale() {
  const context = useContext(SaleContext);
  if (!context) throw new Error('useSale must be used inside SaleProvider');
  return context;
}

export function SaleProvider({
  tenantId,
  products,
  children,
}: {
  tenantId: string;
  products: PosProduct[];
  children: ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const isOffline = useSyncExternalStore(
    subscribeOnlineStatus,
    getClientOfflineSnapshot,
    getServerOfflineSnapshot,
  );
  const [cachedProducts, setCachedProducts] = useState<PosProduct[]>([]);
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);

  const effectiveProducts = products.length > 0 ? products : cachedProducts;

  const refreshOfflineQueue = useCallback(async () => {
    const queued = await listOfflineSales(tenantId);
    setPendingOfflineCount(queued.length);
  }, [tenantId]);

  const syncNow = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    setIsSyncing(true);
    try {
      const { synced, failed } = await syncOfflineSales(tenantId);
      await refreshOfflineQueue();
      if (synced > 0) {
        gooeyToast.success(
          synced === 1 ? '1 venta offline sincronizada' : `${synced} ventas offline sincronizadas`,
          {
            description:
              failed > 0
                ? `${failed} pendientes con error; revisá stock o reintentá.`
                : 'Stock y caja actualizados.',
            duration: 4500,
            showProgress: false,
            showTimestamp: false,
            preset: 'snappy',
            sound: false,
          },
        );
        router.refresh();
      }
    } finally {
      setIsSyncing(false);
    }
  }, [refreshOfflineQueue, router, tenantId]);

  useEffect(() => {
    if (products.length > 0) {
      void cacheTenantProducts(tenantId, products);
      return;
    }
    let active = true;
    void loadCachedTenantProducts(tenantId).then((loaded) => {
      if (active && loaded.length > 0) setCachedProducts(loaded);
    });
    return () => {
      active = false;
    };
  }, [products, tenantId]);

  useEffect(() => {
    let active = true;
    void listOfflineSales(tenantId).then((queued) => {
      if (active) setPendingOfflineCount(queued.length);
    });

    const onOnline = () => {
      void syncNow();
    };
    window.addEventListener('online', onOnline);
    return () => {
      active = false;
      window.removeEventListener('online', onOnline);
    };
  }, [syncNow, tenantId]);

  const value = useMemo<SaleContextValue>(
    () => ({
      tenantId,
      openSale: () => setOpen(true),
      isOffline,
      pendingOfflineCount,
      refreshOfflineQueue,
      syncNow,
    }),
    [isOffline, pendingOfflineCount, refreshOfflineQueue, syncNow, tenantId],
  );

  return (
    <SaleContext.Provider value={value}>
      {isOffline || pendingOfflineCount > 0 ? (
        <div className="no-print sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 bg-forest-ink px-4 py-2 text-xs text-paper">
          <div className="flex items-center gap-2">
            <CloudOff className="size-4 text-lime-voltage" />
            <span>
              {isOffline
                ? 'Sin conexión: podés seguir cobrando en modo offline.'
                : `${pendingOfflineCount} ${pendingOfflineCount === 1 ? 'venta pendiente' : 'ventas pendientes'} de sincronizar.`}
            </span>
          </div>
          {!isOffline && pendingOfflineCount > 0 ? (
            <Button
              disabled={isSyncing}
              onClick={() => void syncNow()}
              size="xs"
              type="button"
              variant="secondary"
            >
              <RefreshCw className={`size-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Sincronizando...' : 'Sincronizar ahora'}
            </Button>
          ) : null}
        </div>
      ) : null}
      {children}
      <SaleDialog onOpenChange={setOpen} open={open} products={effectiveProducts} />
    </SaleContext.Provider>
  );
}
