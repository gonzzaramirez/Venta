import 'server-only';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { globalBarcodes } from '@/db/schema';
import {
  AR_STARTER_CATALOG,
  type CatalogSourceId,
  type GlobalCatalogEntry,
  type RawOpenFactsProduct,
  mergeAndRankCatalogEntries,
  normalizeBarcode,
  normalizeOpenFactsProduct,
} from '@/lib/global-catalog';

export type BarcodeLookupHit = {
  barcode: string;
  name: string;
  brand: string | null;
  categoryHint: string | null;
  imageUrl: string | null;
  source: string;
};

const OPEN_FACTS_FIELDS =
  'code,product_name,product_name_es,brands,quantity,categories,image_front_small_url,image_front_url,image_url';
const USER_AGENT = 'VentaPOS/1.0 (https://venta.local)';

export function isGs1Configured(): boolean {
  return Boolean(process.env.GS1_API_URL?.trim() && process.env.GS1_API_KEY?.trim());
}

/**
 * Seeds the small starter catalog only when invoked explicitly (e.g. CLI script).
 */
export async function ensureStarterGlobalCatalog(): Promise<void> {
  try {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(globalBarcodes);
    if ((row?.count ?? 0) === 0) {
      await db
        .insert(globalBarcodes)
        .values(
          AR_STARTER_CATALOG.map((item) => ({
            barcode: item.barcode,
            name: item.name,
            brand: item.brand,
            categoryHint: item.categoryHint,
            imageUrl: item.imageUrl ?? null,
            source: item.source,
          })),
        )
        .onConflictDoNothing();
    }
  } catch {
    // Non-fatal.
  }
}

/**
 * Persists external search hits into `global_barcodes`, filling in missing images/brands
 * for existing rows without overwriting already-populated data.
 */
export async function cacheGlobalCatalogEntries(entries: GlobalCatalogEntry[]): Promise<void> {
  if (entries.length === 0) return;
  try {
    await db
      .insert(globalBarcodes)
      .values(
        entries.map((item) => ({
          barcode: item.barcode,
          name: item.name,
          brand: item.brand,
          categoryHint: item.categoryHint,
          imageUrl: item.imageUrl ?? null,
          source: item.source,
        })),
      )
      .onConflictDoUpdate({
        target: globalBarcodes.barcode,
        set: {
          imageUrl: sql`coalesce(${globalBarcodes.imageUrl}, excluded.image_url)`,
          brand: sql`coalesce(${globalBarcodes.brand}, excluded.brand)`,
          categoryHint: sql`coalesce(${globalBarcodes.categoryHint}, excluded.category_hint)`,
          updatedAt: new Date(),
        },
      });
  } catch {
    // Non-fatal cache write failure.
  }
}

/**
 * Optional GS1 Argentina API adapter.
 * Activated only when `GS1_API_URL` and `GS1_API_KEY` are configured in the environment.
 */
async function lookupGs1Argentina(code: string): Promise<BarcodeLookupHit | null> {
  const apiUrl = process.env.GS1_API_URL?.trim();
  const apiKey = process.env.GS1_API_KEY?.trim();
  if (!apiUrl || !apiKey) return null;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const endpoint = apiUrl.includes('{gtin}')
      ? apiUrl.replace('{gtin}', encodeURIComponent(code))
      : `${apiUrl.replace(/\/$/, '')}/${encodeURIComponent(code)}`;
    const response = await fetch(endpoint, {
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'x-api-key': apiKey,
        Accept: 'application/json',
      },
    });
    clearTimeout(timeout);
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      description?: string;
      descripcion?: string;
      name?: string;
      brand?: string;
      marca?: string;
      category?: string;
      categoria?: string;
      netContent?: string;
      contenidoNeto?: string;
      imageUrl?: string;
      imagen?: string;
    };

    const baseName = (payload.description || payload.descripcion || payload.name || '').trim();
    if (!baseName) return null;
    const netContent = (payload.netContent || payload.contenidoNeto || '').trim();
    const name = [baseName, netContent].filter(Boolean).join(' ').slice(0, 140);

    return {
      barcode: code,
      name,
      brand: (payload.brand || payload.marca || '').trim() || null,
      categoryHint: (payload.category || payload.categoria || '').trim() || null,
      imageUrl: (payload.imageUrl || payload.imagen || '').trim() || null,
      source: 'gs1_ar',
    };
  } catch {
    return null;
  }
}

async function lookupOpenFactsHost(
  host: string,
  source: string,
  code: string,
): Promise<BarcodeLookupHit | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const response = await fetch(
      `https://${host}/api/v2/product/${encodeURIComponent(code)}.json?fields=${OPEN_FACTS_FIELDS}`,
      {
        signal: controller.signal,
        headers: { 'User-Agent': USER_AGENT },
      },
    );
    clearTimeout(timeout);
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      status?: number;
      product?: RawOpenFactsProduct;
    };
    if (payload.status !== 1 || !payload.product) return null;

    const normalized = normalizeOpenFactsProduct({ ...payload.product, code }, source);
    if (!normalized) return null;
    return {
      barcode: normalized.barcode,
      name: normalized.name,
      brand: normalized.brand,
      categoryHint: normalized.categoryHint,
      imageUrl: normalized.imageUrl ?? null,
      source: normalized.source,
    };
  } catch {
    return null;
  }
}

async function searchOpenFoodFactsFast(options: {
  query: string;
  argentinaOnly: boolean;
  source: string;
  page: number;
  pageSize: number;
}): Promise<{ items: GlobalCatalogEntry[]; hasMore: boolean }> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5500);
    const terms: string[] = [];
    if (options.query.trim()) terms.push(options.query.trim());
    if (options.argentinaOnly) terms.push('countries_tags:"en:argentina"');
    const qParam = terms.join(' ');
    const url =
      `https://search.openfoodfacts.org/search?q=${encodeURIComponent(qParam)}` +
      `&page=${options.page}&page_size=${options.pageSize}` +
      `&fields=${OPEN_FACTS_FIELDS}`;
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    });
    clearTimeout(timeout);
    if (!response.ok) return { items: [], hasMore: false };

    const payload = (await response.json()) as {
      count?: number;
      hits?: RawOpenFactsProduct[];
    };
    const items = (payload.hits ?? [])
      .map((hit) => normalizeOpenFactsProduct(hit, options.source))
      .filter((entry): entry is GlobalCatalogEntry => entry !== null);
    const totalCount = Number(payload.count ?? 0);
    return {
      items,
      hasMore: totalCount > options.page * options.pageSize,
    };
  } catch {
    return { items: [], hasMore: false };
  }
}

async function searchOpenFactsText(
  host: string,
  source: string,
  query: string,
  page: number,
  pageSize: number,
): Promise<{ items: GlobalCatalogEntry[]; hasMore: boolean }> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    const url =
      `https://${host}/cgi/search.pl?search_terms=${encodeURIComponent(query)}` +
      `&search_simple=1&action=process&json=1&page=${page}&page_size=${pageSize}` +
      `&fields=${OPEN_FACTS_FIELDS}`;
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT },
    });
    clearTimeout(timeout);
    if (!response.ok) return { items: [], hasMore: false };

    const payload = (await response.json()) as {
      count?: number;
      products?: RawOpenFactsProduct[];
    };
    const items = (payload.products ?? [])
      .map((product) => normalizeOpenFactsProduct(product, source))
      .filter((entry): entry is GlobalCatalogEntry => entry !== null);
    const totalCount = Number(payload.count ?? 0);
    return {
      items,
      hasMore: totalCount > page * pageSize,
    };
  } catch {
    return { items: [], hasMore: false };
  }
}

async function fetchPopularOpenFacts(
  host: string,
  source: string,
  countryFilter: string | null,
  page: number,
  pageSize: number,
): Promise<{ items: GlobalCatalogEntry[]; hasMore: boolean }> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    const countryParam = countryFilter ? `countries_tags_en=${encodeURIComponent(countryFilter)}&` : '';
    const url =
      `https://${host}/api/v2/search?${countryParam}sort_by=unique_scans_n` +
      `&page=${page}&page_size=${pageSize}&fields=${OPEN_FACTS_FIELDS}`;
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT },
    });
    clearTimeout(timeout);
    if (!response.ok) return { items: [], hasMore: false };

    const payload = (await response.json()) as {
      count?: number;
      products?: RawOpenFactsProduct[];
    };
    const items = (payload.products ?? [])
      .map((product) => normalizeOpenFactsProduct(product, source))
      .filter((entry): entry is GlobalCatalogEntry => entry !== null);
    const totalCount = Number(payload.count ?? 0);
    return {
      items,
      hasMore: totalCount > page * pageSize,
    };
  } catch {
    return { items: [], hasMore: false };
  }
}

/**
 * Looks up a specific barcode strictly across the requested online sources.
 */
async function lookupBarcodeInOnlineSources(
  code: string,
  sources: CatalogSourceId[],
): Promise<GlobalCatalogEntry[]> {
  const lookups: Array<Promise<BarcodeLookupHit | null>> = [];

  if (sources.includes('gs1_ar')) {
    lookups.push(lookupGs1Argentina(code));
  }
  if (sources.includes('openfoodfacts_ar') || sources.includes('openfoodfacts_world')) {
    const sourceTag = sources.includes('openfoodfacts_ar')
      ? 'openfoodfacts_ar'
      : 'openfoodfacts_world';
    lookups.push(lookupOpenFactsHost('world.openfoodfacts.org', sourceTag, code));
  }
  if (sources.includes('openbeautyfacts')) {
    lookups.push(lookupOpenFactsHost('world.openbeautyfacts.org', 'openbeautyfacts', code));
  }
  if (sources.includes('openproductsfacts')) {
    lookups.push(lookupOpenFactsHost('world.openproductsfacts.org', 'openproductsfacts', code));
  }

  const hits = (await Promise.all(lookups)).filter((hit): hit is BarcodeLookupHit => hit !== null);
  const merged = mergeAndRankCatalogEntries([hits]);
  await cacheGlobalCatalogEntries(merged);
  return merged;
}

/**
 * Live online product search strictly honoring the user's chosen `sources`.
 */
export async function searchOnlineCatalog(options: {
  query: string;
  sources: CatalogSourceId[];
  page?: number;
  pageSize?: number;
}): Promise<{ items: GlobalCatalogEntry[]; hasMore: boolean }> {
  const query = options.query.trim();
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(30, Math.max(6, options.pageSize ?? 24));
  const onlineSources = options.sources.filter((s) => s !== 'local');

  if (onlineSources.length === 0) {
    return { items: [], hasMore: false };
  }

  // Exact barcode lookup path across the selected sources.
  const maybeBarcode = normalizeBarcode(query);
  if (maybeBarcode && query.replace(/[^0-9]/g, '').length === query.replace(/[\s-]/g, '').length) {
    const items = await lookupBarcodeInOnlineSources(maybeBarcode, onlineSources);
    return { items, hasMore: false };
  }

  const isMulti = onlineSources.length > 1;

  // Empty query: show popular products WITH photos from the selected source(s).
  if (!query) {
    const popularRequests: Array<Promise<{ items: GlobalCatalogEntry[]; hasMore: boolean }>> = [];

    if (onlineSources.includes('openfoodfacts_ar')) {
      popularRequests.push(
        searchOpenFoodFactsFast({
          query: '',
          argentinaOnly: true,
          source: 'openfoodfacts_ar',
          page,
          pageSize,
        }).then((res) =>
          res.items.length > 0
            ? res
            : fetchPopularOpenFacts(
                'world.openfoodfacts.org',
                'openfoodfacts_ar',
                'argentina',
                page,
                pageSize,
              ),
        ),
      );
    } else if (onlineSources.includes('openfoodfacts_world')) {
      popularRequests.push(
        searchOpenFoodFactsFast({
          query: '',
          argentinaOnly: false,
          source: 'openfoodfacts_world',
          page,
          pageSize,
        }).then((res) =>
          res.items.length > 0
            ? res
            : fetchPopularOpenFacts('world.openfoodfacts.org', 'openfoodfacts_world', null, page, pageSize),
        ),
      );
    } else if (onlineSources.includes('openbeautyfacts')) {
      popularRequests.push(
        fetchPopularOpenFacts('world.openbeautyfacts.org', 'openbeautyfacts', null, page, pageSize),
      );
    } else if (onlineSources.includes('openproductsfacts')) {
      popularRequests.push(
        fetchPopularOpenFacts('world.openproductsfacts.org', 'openproductsfacts', null, page, pageSize),
      );
    }

    if (popularRequests.length === 0) {
      return { items: [], hasMore: false };
    }

    const settled = await Promise.all(popularRequests);
    const merged = mergeAndRankCatalogEntries(settled.map((s) => s.items));
    await cacheGlobalCatalogEntries(merged);
    return {
      items: merged,
      hasMore: settled.some((s) => s.hasMore),
    };
  }

  // Live text search on the explicitly chosen sources.
  const requests: Array<Promise<{ items: GlobalCatalogEntry[]; hasMore: boolean }>> = [];
  const offArIndex = onlineSources.includes('openfoodfacts_ar') ? requests.length : -1;

  if (onlineSources.includes('openfoodfacts_ar')) {
    requests.push(
      searchOpenFoodFactsFast({
        query,
        argentinaOnly: true,
        source: 'openfoodfacts_ar',
        page,
        pageSize,
      }).then((res) =>
        res.items.length > 0
          ? res
          : searchOpenFactsText('ar.openfoodfacts.org', 'openfoodfacts_ar', query, page, pageSize),
      ),
    );
  }
  if (onlineSources.includes('openfoodfacts_world')) {
    requests.push(
      searchOpenFoodFactsFast({
        query,
        argentinaOnly: false,
        source: 'openfoodfacts_world',
        page,
        pageSize: isMulti ? 12 : pageSize,
      }).then((res) =>
        res.items.length > 0
          ? res
          : searchOpenFactsText(
              'world.openfoodfacts.org',
              'openfoodfacts_world',
              query,
              page,
              isMulti ? 12 : pageSize,
            ),
      ),
    );
  }
  if (onlineSources.includes('openbeautyfacts')) {
    requests.push(
      searchOpenFactsText(
        'world.openbeautyfacts.org',
        'openbeautyfacts',
        query,
        page,
        isMulti ? 8 : pageSize,
      ),
    );
  }
  if (onlineSources.includes('openproductsfacts')) {
    requests.push(
      searchOpenFactsText(
        'world.openproductsfacts.org',
        'openproductsfacts',
        query,
        page,
        isMulti ? 8 : pageSize,
      ),
    );
  }

  if (requests.length === 0) {
    return { items: [], hasMore: false };
  }

  const settled = await Promise.all(requests);
  const lists = settled.map((s) => s.items);
  let hasMore = settled.some((s) => s.hasMore);

  // When searching in multi-source mode and ar.openfoodfacts returned < 4 results on page 1,
  // widen to world.openfoodfacts unless the user explicitly chose openfoodfacts_world already.
  if (
    isMulti &&
    offArIndex >= 0 &&
    !onlineSources.includes('openfoodfacts_world') &&
    page === 1 &&
    (settled[offArIndex]?.items.length ?? 0) < 4
  ) {
    const wider = await searchOpenFactsText(
      'world.openfoodfacts.org',
      'openfoodfacts_world',
      query,
      1,
      14,
    );
    lists.push(wider.items);
    hasMore = hasMore || wider.hasMore;
  }

  const merged = mergeAndRankCatalogEntries(lists);
  await cacheGlobalCatalogEntries(merged);
  return { items: merged, hasMore };
}

/**
 * Resolves a single barcode from:
 * 1. Local shared `global_barcodes` cache
 * 2. Optional GS1 Argentina API (if configured via env)
 * 3. Open Food Facts -> Open Beauty Facts -> Open Products Facts
 */
export async function lookupGlobalBarcode(
  rawCode: string,
  options?: { requireImage?: boolean },
): Promise<BarcodeLookupHit | null> {
  const code = normalizeBarcode(rawCode) ?? rawCode.replace(/[^0-9A-Za-z-]/g, '').slice(0, 64);
  if (code.length < 6) return null;

  const [cached] = await db
    .select()
    .from(globalBarcodes)
    .where(eq(globalBarcodes.barcode, code))
    .limit(1);

  if (cached && (cached.imageUrl || !options?.requireImage)) {
    return {
      barcode: cached.barcode,
      name: cached.name,
      brand: cached.brand,
      categoryHint: cached.categoryHint,
      imageUrl: cached.imageUrl,
      source: cached.source,
    };
  }

  const external =
    (await lookupGs1Argentina(code)) ??
    (await lookupOpenFactsHost('world.openfoodfacts.org', 'openfoodfacts_ar', code)) ??
    (await lookupOpenFactsHost('world.openbeautyfacts.org', 'openbeautyfacts', code)) ??
    (await lookupOpenFactsHost('world.openproductsfacts.org', 'openproductsfacts', code));

  if (!external) {
    return cached
      ? {
          barcode: cached.barcode,
          name: cached.name,
          brand: cached.brand,
          categoryHint: cached.categoryHint,
          imageUrl: cached.imageUrl,
          source: cached.source,
        }
      : null;
  }

  await cacheGlobalCatalogEntries([external]);

  if (cached) {
    return {
      barcode: cached.barcode,
      name: cached.name,
      brand: cached.brand ?? external.brand,
      categoryHint: cached.categoryHint ?? external.categoryHint,
      imageUrl: external.imageUrl ?? cached.imageUrl,
      source: cached.source,
    };
  }

  return external;
}
