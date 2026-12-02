import 'dotenv/config';
import { and, eq, sql } from 'drizzle-orm';
import { db, withTenant } from '../db';
import { auditLog, categories, products, tenants } from '../db/schema';

const STORES = [
  { name: 'Jumbo', baseUrl: 'https://www.jumbo.com.ar' },
  { name: 'Disco', baseUrl: 'https://www.disco.com.ar' },
  { name: 'Vea', baseUrl: 'https://www.vea.com.ar' },
];

const QUERIES = [
  'coca cola',
  'pepsi',
  'sprite',
  'fanta',
  'agua mineral',
  'agua con gas',
  'jugo',
  'cerveza',
  'vino',
  'fernet',
  'galletitas',
  'alfajor',
  'chocolate',
  'caramelos',
  'chicles',
  'papas fritas',
  'palitos',
  'mani',
  'helado',
  'yogur',
  'yerba mate',
  'cafe',
  'te',
  'mate cocido',
  'leche',
  'queso',
  'jamon',
  'pan lactal',
  'azucar',
  'harina',
  'fideos',
  'arroz',
  'aceite',
  'detergente',
  'lavandina',
  'jabon',
  'papel higienico',
  'servilletas',
  'pilas',
  'encendedor',
  'desodorante',
  'pasta dental',
  'shampoo',
  'repelente',
];

type ImportedProduct = {
  barcode: string;
  name: string;
  image: string | null;
  priceCents: number;
  category: string;
  unit: string;
  source: string;
};

function categoryFrom(raw: string) {
  const first = raw.split('/').filter(Boolean)[0];
  return first ? first.replace(/-/g, ' ') : 'General';
}

function unitFrom(productDataJson: string) {
  try {
    const data = JSON.parse(productDataJson);
    const unit = String(data.measurement_unit_un || data.MeasurementUnitUn || '').toLowerCase();
    if (unit.includes('kg')) return 'kg';
    if (unit.includes('g')) return 'gram';
    if (unit.includes('l')) return 'liter';
  } catch {
    // Keep the default unit when the supermarket payload is not JSON.
  }
  return 'unit';
}

async function fetchStore(store: { name: string; baseUrl: string }, query: string, from: number, to: number) {
  const hash = 'a96c5ed03ef513568c34b63a4bf8da055ea6296293ee02eadb56e2e895eaffbc';
  const variables = {
    skusFilter: 'FIRST_AVAILABLE',
    simulationBehavior: 'default',
    installmentCriteria: 'MAX_WITHOUT_INTEREST',
    productOriginVtex: false,
    map: 'ft',
    query,
    orderBy: 'OrderByScoreDESC',
    from,
    to,
    selectedFacets: [{ key: 'ft', value: query }],
    fullText: query,
    hideUnavailableItems: true,
    facetsBehavior: 'Static',
    categoryTreeBehavior: 'default',
    withFacets: false,
  };
  const extensions = {
    persistedQuery: { version: 1, sha256Hash: hash, sender: 'vtex.store-resources@0.x', provider: 'vtex.search-graphql@0.x' },
    variables: Buffer.from(JSON.stringify(variables)).toString('base64'),
  };
  const params = new URLSearchParams({
    workspace: 'master',
    maxAge: 'short',
    appsEtag: 'remove',
    domain: 'store',
    locale: 'es-AR',
    operationName: 'productSearchV3',
    variables: '{}',
    extensions: JSON.stringify(extensions),
  });
  const response = await fetch(`${store.baseUrl}/_v/segment/graphql/v1/?${params.toString()}`, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });
  if (!response.ok) throw new Error(`${store.name} ${response.status}`);

  const json = await response.json();
  const products = json?.data?.productSearch?.products ?? [];
  const result: ImportedProduct[] = [];

  for (const product of products) {
    const item = product.items?.[0];
    const offer = item?.sellers?.[0]?.commertialOffer;
    const price = Number(offer?.Price ?? 0);
    const barcode = String(item?.itemId || product.productReference || product.productId || '').trim();
    const image = item?.images?.[0]?.imageUrl ?? null;
    if (!barcode || !product.productName || price <= 0) continue;

    let productDataJson = '{}';
    const config = product.specificationGroups?.find((group: { name?: string }) => group.name === 'Configuraciones');
    const spec = config?.specifications?.find((item: { name?: string; values?: string[] }) => item.name === 'ProductData');
    if (spec?.values?.[0]) productDataJson = spec.values[0];

    result.push({
      barcode,
      name: product.productName,
      image,
      priceCents: Math.round(price * 100),
      category: categoryFrom(product.categories?.[0] ?? ''),
      unit: unitFrom(productDataJson),
      source: store.name,
    });
  }

  return result;
}

async function main() {
  const collected = new Map<string, ImportedProduct>();

  for (const store of STORES) {
    for (const query of QUERIES) {
      for (let page = 0; page < 3 && collected.size < 500; page++) {
        try {
          const items = await fetchStore(store, query, page * 20, page * 20 + 19);
          for (const item of items) {
            if (!collected.has(item.barcode)) collected.set(item.barcode, item);
          }
        } catch (error) {
          console.error(`${store.name} ${query} page ${page}:`, error);
        }
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
    }
  }

  const allProducts = [...collected.values()].slice(0, 200);
  const args = process.argv.slice(2);
  const tenantArg = args.find((arg) => arg.startsWith('--tenant='))?.split('=')[1];
  const allTenants = await db.select({ id: tenants.id, name: tenants.name, slug: tenants.slug }).from(tenants);
  const tenantsToSeed = tenantArg ? allTenants.filter((tenant) => tenant.slug === tenantArg) : allTenants;
  if (tenantsToSeed.length === 0) throw new Error('No tenants matched the --tenant filter');

  for (const tenant of tenantsToSeed) {
    const summary = await withTenant(tenant.id, async (tx) => {
      const existingCategories = await tx
        .select()
        .from(categories)
        .where(eq(categories.tenantId, tenant.id));
      const categoryIds = new Map(existingCategories.map((category) => [category.name.toLowerCase(), category.id]));

      let position = existingCategories.length;
      for (const name of new Set(allProducts.map((product) => product.category))) {
        if (categoryIds.has(name.toLowerCase())) continue;
        const [created] = await tx
          .insert(categories)
          .values({ tenantId: tenant.id, name, position: position++ })
          .returning();
        categoryIds.set(name.toLowerCase(), created.id);
      }

      let added = 0;
      let updated = 0;
      for (const item of allProducts) {
        const categoryId = categoryIds.get(item.category.toLowerCase());
        const [existing] = await tx
          .select({ id: products.id })
          .from(products)
          .where(and(eq(products.tenantId, tenant.id), eq(products.barcode, item.barcode)))
          .limit(1);

        if (!existing) {
          await tx.insert(products).values({
            tenantId: tenant.id,
            categoryId,
            name: item.name,
            barcode: item.barcode,
            purchasePriceCents: Math.round(item.priceCents * 0.7),
            salePriceCents: item.priceCents,
            stockQuantity: '12',
            minStockQuantity: '4',
            unit: item.unit as 'unit' | 'kg' | 'gram' | 'liter',
            imageUrl: item.image,
            quickSale: item.category === 'Bebidas' || item.category === 'Golosinas',
          });
          added++;
        } else {
          await tx
            .update(products)
            .set({
              name: item.name,
              categoryId,
              salePriceCents: item.priceCents,
              imageUrl: item.image,
            })
            .where(eq(products.id, existing.id));
          updated++;
        }
      }

      await tx.insert(auditLog).values({
        tenantId: tenant.id,
        action: 'catalog.imported',
        entity: 'product',
        metadata: {
          source: STORES.map((store) => store.name).join(', '),
          imported: allProducts.length,
          added,
          updated,
          categories: [...new Set(allProducts.map((product) => product.category))],
        },
      });

      const [totalRow] = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(products)
        .where(eq(products.tenantId, tenant.id));

      return { tenant: tenant.name, added, updated, total: totalRow.total };
    });
    console.log(JSON.stringify(summary, null, 2));
  }

  console.log(`IMPORTED ${allProducts.length} PRODUCTS FROM ${STORES.map((store) => store.name).join(', ')}`);
}

main().catch((error) => {
  console.error('IMPORT_FAILED', error);
  process.exit(1);
});
