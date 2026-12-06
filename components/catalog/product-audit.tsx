'use client';

import { History } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDate } from '@/lib/format';

export type ProductAuditEntry = {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  actorName: string | null;
  actorEmail: string | null;
};

type BadgeVariant = 'default' | 'secondary' | 'outline' | 'destructive';

const actionLabels: Record<string, { label: string; variant: BadgeVariant }> = {
  'product.created': { label: 'Producto creado', variant: 'secondary' },
  'product.updated': { label: 'Producto editado', variant: 'outline' },
  'product.stock_adjusted': { label: 'Stock ajustado', variant: 'default' },
  'product.stock_batch_adjusted': { label: 'Stock rápido (lote)', variant: 'default' },
  'product.stock_csv_imported': { label: 'Stock importado CSV', variant: 'default' },
  'product.added_from_global_catalog': { label: 'Alta desde Catálogo AR', variant: 'secondary' },
  'product.csv_imported': { label: 'Catálogo importado CSV', variant: 'secondary' },
  'product.deactivated': { label: 'Producto dado de baja', variant: 'destructive' },
  'category.created': { label: 'Categoría creada', variant: 'outline' },
  'category.renamed': { label: 'Categoría renombrada', variant: 'outline' },
  'category.deactivated': { label: 'Categoría dada de baja', variant: 'destructive' },
};

function formatTimestamp(value: string) {
  const time = new Date(value).toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${formatDate(value)} · ${time}`;
}

function metadataName(metadata: Record<string, unknown> | null) {
  return typeof metadata?.name === 'string' ? metadata.name : null;
}

function metadataDetails(entry: ProductAuditEntry) {
  const metadata = entry.metadata;
  if (!metadata) return null;

  const parts: string[] = [];

  if (typeof metadata.reason === 'string') parts.push(`Motivo: ${metadata.reason}`);
  if (typeof metadata.delta === 'number') {
    parts.push(`Movimiento: ${metadata.delta > 0 ? '+' : ''}${metadata.delta}`);
  }
  if (typeof metadata.balance === 'number') parts.push(`Stock final: ${metadata.balance}`);
  if (typeof metadata.stock === 'number') parts.push(`Stock inicial: ${metadata.stock}`);
  if (typeof metadata.added === 'number') parts.push(`Agregados: ${metadata.added}`);
  if (typeof metadata.created === 'number') parts.push(`Nuevos: ${metadata.created}`);
  if (typeof metadata.updated === 'number') parts.push(`Actualizados: ${metadata.updated}`);
  if (typeof metadata.previousName === 'string') parts.push(`Antes: ${metadata.previousName}`);
  if (Array.isArray(metadata.changed)) {
    parts.push(
      metadata.changed.length > 0
        ? `Campos: ${metadata.changed.filter((item) => typeof item === 'string').join(', ')}`
        : 'Sin cambios de campos',
    );
  }

  return parts.length > 0 ? parts.join(' · ') : null;
}

export function ProductAudit({ entries }: { entries: ProductAuditEntry[] }) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <div className="space-y-1">
          <CardTitle>Auditoría de productos</CardTitle>
          <CardDescription>
            Últimos 50 movimientos del catálogo: altas, ediciones, ajustes de stock y bajas.
          </CardDescription>
        </div>
        <Badge variant="secondary">{entries.length}</Badge>
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-[10px] border border-dashed border-border px-4 py-10 text-center">
            <History className="size-5 text-muted-foreground" />
            <p className="text-sm text-slate">Todavía no hay movimientos registrados.</p>
          </div>
        ) : (
          <div className="max-h-[520px] divide-y divide-border overflow-y-auto pr-1">
            {entries.map((entry) => {
              const meta = actionLabels[entry.action] ?? {
                label: entry.action,
                variant: 'outline' as BadgeVariant,
              };
              const name = metadataName(entry.metadata);
              const details = metadataDetails(entry);
              const actor = entry.actorName ?? entry.actorEmail ?? 'Sistema';

              return (
                <div
                  key={entry.id}
                  className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                      <span className="truncate text-sm font-medium text-foreground">
                        {name ?? '—'}
                      </span>
                    </div>
                    {details ? (
                      <p className="text-xs leading-relaxed text-muted-foreground">{details}</p>
                    ) : null}
                  </div>
                  <div className="shrink-0 text-left text-xs text-muted-foreground sm:text-right">
                    <p className="font-medium text-foreground">{actor}</p>
                    {entry.actorName && entry.actorEmail ? (
                      <p className="truncate">{entry.actorEmail}</p>
                    ) : null}
                    <p className="font-mono tabular-nums">{formatTimestamp(entry.createdAt)}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
