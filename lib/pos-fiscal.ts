import 'server-only';
import { eq } from 'drizzle-orm';
import { withTenant } from '@/db';
import { fiscalConfigs } from '@/db/schema';
import type { TaxCondition } from '@/lib/arca-rules';
import type { PosFiscalInfo } from '@/lib/invoice-recipient';

/**
 * Estado fiscal mínimo que necesita el POS para ofrecer la casilla "Facturar esta venta".
 * No expone certificados ni claves: sólo si hay configuración, la condición del emisor
 * y si la emisión automática está activa.
 */
export async function getPosFiscalInfo(tenantId: string): Promise<PosFiscalInfo> {
  const [row] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        taxCondition: fiscalConfigs.taxCondition,
        autoIssueOnSale: fiscalConfigs.autoIssueOnSale,
      })
      .from(fiscalConfigs)
      .where(eq(fiscalConfigs.tenantId, tenantId))
      .limit(1),
  );

  if (!row) {
    return {
      configured: false,
      emitterTaxCondition: null,
      autoIssueOnSale: false,
      canViewInvoices: false,
    };
  }

  return {
    configured: true,
    emitterTaxCondition: row.taxCondition as TaxCondition,
    autoIssueOnSale: row.autoIssueOnSale,
    canViewInvoices: false,
  };
}
