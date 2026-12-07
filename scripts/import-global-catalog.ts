import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { db } from '../db';
import { globalBarcodes } from '../db/schema';
import {
  AR_STARTER_CATALOG,
  type GlobalCatalogEntry,
  normalizeBarcode,
  parseGlobalCatalogCsv,
} from '../lib/global-catalog';

const CHUNK_SIZE = 500;

async function upsertEntries(entries: GlobalCatalogEntry[]) {
  let processed = 0;
  for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
    const batch = entries.slice(i, i + CHUNK_SIZE);
    await db
      .insert(globalBarcodes)
      .values(
        batch.map((item) => ({
          barcode: item.barcode,
          name: item.name,
          brand: item.brand,
          categoryHint: item.categoryHint,
          imageUrl: item.imageUrl ?? null,
          source: item.source,
        })),
      )
      .onConflictDoNothing();
    processed += batch.length;
  }
  return processed;
}

async function fetchOpenFoodFactsArgentina(pages: number): Promise<GlobalCatalogEntry[]> {
  const entries = new Map<string, GlobalCatalogEntry>();
  const pageSize = 100;

  for (let page = 1; page <= pages; page++) {
    const url = `https://world.openfoodfacts.org/api/v2/search?countries_tags_en=argentina&fields=code,product_name,product_name_es,brands,quantity,categories,image_front_small_url&page_size=${pageSize}&page=${page}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'VentaPOS/1.0 (https://venta.local)' },
    });
    if (!res.ok) {
      throw new Error(`Open Food Facts respondió HTTP ${res.status} en página ${page}`);
    }
    const payload = (await res.json()) as {
      products?: Array<{
        code?: string;
        product_name_es?: string;
        product_name?: string;
        brands?: string;
        quantity?: string;
        categories?: string;
        image_front_small_url?: string;
      }>;
    };

    const items = payload.products ?? [];
    if (items.length === 0) break;

    for (const p of items) {
      const barcode = normalizeBarcode(p.code);
      const baseName = (p.product_name_es || p.product_name || '').replace(/\s+/g, ' ').trim();
      if (!barcode || !baseName) continue;
      const quantity = (p.quantity ?? '').trim();
      const name = (
        quantity && !baseName.toLowerCase().includes(quantity.toLowerCase())
          ? `${baseName} ${quantity}`
          : baseName
      ).slice(0, 140);
      const brand = p.brands?.split(',')[0]?.trim().slice(0, 80) || null;
      const categoryHint = p.categories?.split(',')[0]?.trim().slice(0, 80) || null;

      if (!entries.has(barcode)) {
        entries.set(barcode, {
          barcode,
          name,
          brand,
          categoryHint,
          imageUrl: p.image_front_small_url ?? null,
          source: 'openfoodfacts',
        });
      }
    }
    console.log(`Open Food Facts página ${page}/${pages}: ${entries.size} productos acumulados.`);
  }

  return [...entries.values()];
}

function printUsage() {
  console.log(`Uso:
  npx tsx scripts/import-global-catalog.ts --starter
  npx tsx scripts/import-global-catalog.ts --sepa <ruta/productos.csv>
  npx tsx scripts/import-global-catalog.ts --csv <ruta/catalogo.csv>
  npx tsx scripts/import-global-catalog.ts --openfoodfacts [paginas=5]
`);
}

async function main() {
  const args = process.argv.slice(2);
  const mode = args[0];

  if (!mode || mode === '--help' || mode === '-h') {
    printUsage();
    return;
  }

  if (mode === '--starter') {
    const count = await upsertEntries(AR_STARTER_CATALOG);
    console.log(`Catálogo base argentino sincronizado: ${count} productos.`);
    return;
  }

  if (mode === '--sepa' || mode === '--csv') {
    const filePath = args[1];
    if (!filePath) {
      console.error(`Indicá la ruta del archivo CSV después de ${mode}.`);
      process.exit(1);
    }
    const text = await readFile(filePath, 'utf8');
    const source = mode === '--sepa' ? 'sepa' : 'csv';
    const parsed = parseGlobalCatalogCsv(text, source);
    console.log(
      `Leídos ${parsed.rows.length} productos válidos (${parsed.errors.length} líneas omitidas).`,
    );
    const count = await upsertEntries(parsed.rows);
    console.log(`Importación finalizada: ${count} productos procesados en global_barcodes.`);
    return;
  }

  if (mode === '--openfoodfacts') {
    const pages = Math.max(1, Math.min(50, Number(args[1] ?? 5) || 5));
    const entries = await fetchOpenFoodFactsArgentina(pages);
    const count = await upsertEntries(entries);
    console.log(`Importación Open Food Facts Argentina lista: ${count} productos procesados.`);
    return;
  }

  printUsage();
  process.exit(1);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('IMPORT_GLOBAL_CATALOG_FAILED', error);
    process.exit(1);
  });
