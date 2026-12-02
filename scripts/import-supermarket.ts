import 'dotenv/config';
import { and, eq, sql } from 'drizzle-orm';
import { db, withTenant } from '../db';
import { auditLog, categories, products, tenants } from '../db/schema';

const DEFAULT_STORES = [
  { name: 'Jumbo', baseUrl: 'https://www.jumbo.com.ar' },
  { name: 'Disco', baseUrl: 'https://www.disco.com.ar' },
  { name: 'Vea', baseUrl: 'https://www.vea.com.ar' },
];

const DEFAULT_QUERIES = [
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
  'gaseosa',
  'vodka',
  'whisky',
  'ron',
  'gin',
  'aperitivo',
  'snack',
  'turrón',
  'pan dulce',
  'tostadas',
  'mermelada',
  'dulce de leche',
  'cafe instantaneo',
  'edulcorante',
  'gaseosa sin azucar',
  'bebida energetica',
  'mayonesa',
  'ketchup',
  'mostaza',
  'sal',
  'pimienta',
  'oregano',
  'caldo',
  'sopa',
  'pure',
  'milanesa',
  'hamburguesa',
  'salchicha',
  'mortadela',
  'tocino',
  'panceta',
  'lomo',
  'bife',
  'pollo',
  'carne molida',
  'atun',
  'sardina',
  'palmitos',
  'aceitunas',
  'pepinos',
  'choclo',
  'arvejas',
  'lentejas',
  'porotos',
  'garbanzos',
  'polenta',
  'salsa tomate',
  'tomate triturado',
  'galletitas saladas',
  'pan rallado',
  'bizcochuelo',
  'flan',
  'gelatina',
  'manzana',
  'banana',
  'naranja',
  'pera',
  'uva',
  'frutilla',
  'limon',
  'papa',
  'cebolla',
  'ajo',
  'zanahoria',
  'lechuga',
  'tomate',
  'zapallo',
  'zapallito',
  'brocoli',
  'coliflor',
  'espinaca',
  'acelga',
  'pimiento',
  'berenjena',
  'batata',
  'choclo fresco',
  'quinoa',
  'avena',
  'granola',
  'cereal',
  'tostadas arroz',
  'galletitas arroz',
  'chupetin',
  'chocolate blanco',
  'cocoa',
  'cacao',
  'dulce de membrillo',
  'almendras',
  'nueces',
  'avellanas',
  'pasas de uva',
  'ciruela seca',
  'dátiles',
  'turron de mani',
  'manteca',
  'crema',
  'ricota',
  'mozzarella',
  'parmesano',
  'cheddar',
  'feta',
  'danette',
  'flan casero',
  'yogur bebible',
  'leche condensada',
  'leche en polvo',
  'cafe molido',
  'cafe en grano',
  'te verde',
  'te negro',
  'mate',
  'yerba organica',
  'azucar impalpable',
  'azucar rubia',
  'stevia',
  'sacarina',
  'edulcorante liquido',
  'harina integral',
  'harina leudante',
  'maicena',
  'levadura',
  'bicarbonato',
  'polvo hornear',
  'vainilla',
  'canela',
  'nuez moscada',
  'laurel',
  'pimenton',
  'comino',
  'curry',
  'ajo en polvo',
  'cebolla en polvo',
  'caldo pollo',
  'caldo verdura',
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

type Store = { name: string; baseUrl: string };

function arg(name: string) {
  return process.argv.slice(2).find((item) => item.startsWith(`${name}=`))?.slice(name.length + 1);
}

function numberArg(name: string, fallback: number) {
  const value = Number(arg(name));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function listArg(name: string, fallback: string[]) {
  const value = arg(name);
  return value ? value.split(',').map((item) => item.trim()).filter(Boolean) : fallback;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function categoryFrom(raw: unknown) {
  if (typeof raw !== 'string') return 'General';
  const first = raw.split('/').filter(Boolean)[0];
  return first ? first.replace(/-/g, ' ') : 'General';
}

function unitFrom(productDataJson: string, category: string) {
  // Only produce and bakery are sold by weight; everything else is a packaged unit.
  const weighable = /frut|verdur|panader|pasteler/i.test(category);
  if (!weighable) return 'unit';
  try {
    const data = JSON.parse(productDataJson) as Record<string, unknown>;
    // measurement_unit is the actual selling unit (un = packaged unit, kg = weighed).
    const sellingUnit = String(data.measurement_unit || data.MeasurementUnit || '').toLowerCase();
    if (sellingUnit === 'kg') return 'kg';
    if (sellingUnit === 'g' || sellingUnit === 'gr' || sellingUnit === 'gram') return 'gram';
  } catch {
    // Keep the default unit when the supermarket payload is not JSON.
  }
  return 'unit';
}

function productDataJson(product: Record<string, unknown>) {
  const groups = Array.isArray(product.specificationGroups) ? product.specificationGroups : [];
  const config = groups.find((group) => (group as { name?: string }).name === 'Configuraciones');
  const spec = (config as { specifications?: Array<{ name?: string; values?: string[] }> })?.specifications?.find(
    (item) => item.name === 'ProductData',
  );
  return spec?.values?.[0] ?? '{}';
}

async function fetchWithRetry(url: string, attempts = 3) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 Venta Catalog Importer' } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      lastError = error;
      await sleep(300 * attempt);
    }
  }
  throw lastError;
}

async function fetchStore(store: Store, query: string, from: number, to: number, hash: string) {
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
  const json = await fetchWithRetry(`${store.baseUrl}/_v/segment/graphql/v1/?${params.toString()}`);
  const products = Array.isArray(json?.data?.productSearch?.products) ? json.data.productSearch.products : [];
  const result: ImportedProduct[] = [];

  for (const product of products) {
    const item = Array.isArray(product.items) ? product.items[0] : undefined;
    const offer = item?.sellers?.[0]?.commertialOffer;
    const price = Number(offer?.Price ?? 0);
    const barcode = String(item?.itemId || product.productReference || product.productId || '').trim();
    const image = item?.images?.[0]?.imageUrl ?? null;
    if (!barcode || !product.productName || price <= 0) continue;

    result.push({
      barcode,
      name: product.productName,
      image,
      priceCents: Math.round(price * 100),
      category: categoryFrom(product.categories?.[0]),
      unit: unitFrom(productDataJson(product), categoryFrom(product.categories?.[0])),
      source: store.name,
    });
  }

  return result;
}

async function main() {
  const stores = DEFAULT_STORES.filter((store) => listArg('--stores', DEFAULT_STORES.map((item) => item.name)).includes(store.name));
  if (stores.length === 0) throw new Error('No stores matched --stores');

  const queries = listArg('--queries', DEFAULT_QUERIES);
  const pages = numberArg('--pages', 3);
  const maxProducts = numberArg('--max', 500);
  const tenantArg = arg('--tenant');
  const delayMs = numberArg('--delay', 150);

  const collected = new Map<string, ImportedProduct>();

  for (const store of stores) {
    for (const query of queries) {
      if (collected.size >= maxProducts) break;
      for (let page = 0; page < pages && collected.size < maxProducts; page++) {
        try {
          const items = await fetchStore(store, query, page * 20, page * 20 + 19, process.env.VTEX_SHA256_HASH || 'a96c5ed03ef513568c34b63a4bf8da055ea6296293ee02eadb56e2e895eaffbc');
          for (const item of items) {
            if (!collected.has(item.barcode)) collected.set(item.barcode, item);
          }
          console.log(`${store.name} "${query}" page ${page + 1}: +${items.length} (total ${collected.size})`);
        } catch (error) {
          console.error(`${store.name} "${query}" page ${page}:`, error);
        }
        await sleep(delayMs);
      }
    }
  }

  const allProducts = [...collected.values()].slice(0, maxProducts);
  const allTenants = await db.select({ id: tenants.id, name: tenants.name, slug: tenants.slug }).from(tenants);
  const tenantsToSeed = tenantArg ? allTenants.filter((tenant) => tenant.slug === tenantArg) : allTenants;
  if (tenantsToSeed.length === 0) throw new Error('No tenants matched --tenant');

  for (const tenant of tenantsToSeed) {
    const summary = await withTenant(tenant.id, async (tx) => {
      const existingCategories = await tx.select().from(categories).where(eq(categories.tenantId, tenant.id));
      const categoryIds = new Map(existingCategories.map((category) => [category.name.toLowerCase(), category.id]));
      let position = existingCategories.length;

      for (const name of new Set(allProducts.map((product) => product.category))) {
        if (categoryIds.has(name.toLowerCase())) continue;
        const [created] = await tx.insert(categories).values({ tenantId: tenant.id, name, position: position++ }).returning();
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
              unit: item.unit as 'unit' | 'kg' | 'gram' | 'liter',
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
          source: stores.map((store) => store.name).join(', '),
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

  console.log(`IMPORTED ${allProducts.length} PRODUCTS FROM ${stores.map((store) => store.name).join(', ')}`);
}

main().catch((error) => {
  console.error('IMPORT_FAILED', error);
  process.exit(1);
});
