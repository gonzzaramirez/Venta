import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AR_STARTER_CATALOG,
  DEFAULT_ALL_SOURCES,
  mergeAndRankCatalogEntries,
  normalizeBarcode,
  normalizeOpenFactsProduct,
  parseCatalogSources,
  parseGlobalCatalogCsv,
} from '../lib/global-catalog';

test('AR_STARTER_CATALOG has unique valid Argentine EAN-13 barcodes', () => {
  assert.ok(AR_STARTER_CATALOG.length >= 60);
  const seen = new Set<string>();
  for (const item of AR_STARTER_CATALOG) {
    assert.equal(normalizeBarcode(item.barcode), item.barcode, `Invalid barcode ${item.barcode}`);
    assert.ok(item.barcode.startsWith('779'), `Expected 779 prefix for ${item.barcode}`);
    assert.ok(!seen.has(item.barcode), `Duplicate starter barcode ${item.barcode}`);
    seen.add(item.barcode);
    assert.ok(item.name.trim().length > 0);
    assert.ok(item.categoryHint && item.categoryHint.trim().length > 0);
  }
});

test('normalizeBarcode strips punctuation and rejects too-short codes', () => {
  assert.equal(normalizeBarcode(' 779-0895-000997 '), '7790895000997');
  assert.equal(normalizeBarcode('12345'), null);
  assert.equal(normalizeBarcode(''), null);
  assert.equal(normalizeBarcode(null), null);
});

test('parseGlobalCatalogCsv parses SEPA pipe-delimited exports and deduplicates barcodes', () => {
  const sepaCsv = `\uFEFFid_producto|productos_descripcion|productos_marca|productos_presentacion|productos_categoria
7790895000997|Coca Cola Sabor Original|Coca-Cola|500 ml|Bebidas
7790895000997|Coca Cola Duplicada|Coca-Cola|500 ml|Bebidas
7790070507105|Yerba Mate Taragui 500 g|Taragüi|500 g|Almacén
123|Codigo invalido|Marca||Otros
`;
  const parsed = parseGlobalCatalogCsv(sepaCsv, 'sepa');
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.errors.length, 1);

  assert.equal(parsed.rows[0].barcode, '7790895000997');
  assert.equal(parsed.rows[0].name, 'Coca Cola Sabor Original 500 ml');
  assert.equal(parsed.rows[0].brand, 'Coca-Cola');
  assert.equal(parsed.rows[0].categoryHint, 'Bebidas');
  assert.equal(parsed.rows[0].source, 'sepa');

  // Does not duplicate presentation if already present in description.
  assert.equal(parsed.rows[1].name, 'Yerba Mate Taragui 500 g');
});

test('parseGlobalCatalogCsv supports generic semicolon CSVs', () => {
  const csv = `codigo_barras;nombre;marca;categoria
7793704000904;"Yerba Playadito 500 g";Playadito;Almacén
`;
  const parsed = parseGlobalCatalogCsv(csv, 'csv');
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].barcode, '7793704000904');
  assert.equal(parsed.rows[0].brand, 'Playadito');
});

test('normalizeOpenFactsProduct normalizes image, quantity and Argentine barcode cleanly', () => {
  const hit = normalizeOpenFactsProduct(
    {
      code: '7790895000997',
      product_name_es: 'Coca-Cola Original',
      brands: 'Coca-Cola, Femsa',
      quantity: '500 ml',
      categories: 'Bebidas, Gaseosas',
      image_front_small_url: 'https://images.openfoodfacts.org/coca.jpg',
    },
    'openfoodfacts',
  );
  assert.deepEqual(hit, {
    barcode: '7790895000997',
    name: 'Coca-Cola Original 500 ml',
    brand: 'Coca-Cola',
    categoryHint: 'Bebidas',
    imageUrl: 'https://images.openfoodfacts.org/coca.jpg',
    source: 'openfoodfacts',
  });

  assert.equal(normalizeOpenFactsProduct({ code: '123', product_name: 'Bad' }, 'openfoodfacts'), null);

  const searchALicious = normalizeOpenFactsProduct(
    {
      code: '7798067630041',
      product_name: 'Yerba Mate con Menta',
      brands: ['Dob Arriegui'],
      quantity: '500 grs',
      categories: ['es:Yerba Mate', 'Bebidas'],
      image_url: 'https://images.openfoodfacts.org/yerba.jpg',
    },
    'openfoodfacts_ar',
  );
  assert.deepEqual(searchALicious, {
    barcode: '7798067630041',
    name: 'Yerba Mate con Menta 500 grs',
    brand: 'Dob Arriegui',
    categoryHint: 'Yerba Mate',
    imageUrl: 'https://images.openfoodfacts.org/yerba.jpg',
    source: 'openfoodfacts_ar',
  });
});

test('mergeAndRankCatalogEntries deduplicates barcodes, preserves images and ranks AR photos first', () => {
  const merged = mergeAndRankCatalogEntries([
    [
      {
        barcode: '7790895000997',
        name: 'Coca-Cola 500 ml',
        brand: null,
        categoryHint: 'Bebidas',
        imageUrl: null,
        source: 'ar_starter',
      },
      {
        barcode: '3017620422003',
        name: 'Nutella',
        brand: 'Ferrero',
        categoryHint: 'Untables',
        imageUrl: 'https://img.example/nutella.jpg',
        source: 'openfoodfacts',
      },
    ],
    [
      {
        barcode: '7790895000997',
        name: 'Coca-Cola 500 ml',
        brand: 'Coca-Cola',
        categoryHint: 'Bebidas',
        imageUrl: 'https://img.example/coca.jpg',
        source: 'openfoodfacts',
      },
      {
        barcode: '7790070507105',
        name: 'Yerba sin foto',
        brand: 'Taragüi',
        categoryHint: 'Almacén',
        imageUrl: null,
        source: 'sepa',
      },
    ],
  ]);

  assert.equal(merged.length, 3);
  // Argentine product with photo comes first, then global product with photo, then no-photo product.
  assert.equal(merged[0].barcode, '7790895000997');
  assert.equal(merged[0].imageUrl, 'https://img.example/coca.jpg');
  assert.equal(merged[0].brand, 'Coca-Cola');
  assert.equal(merged[1].barcode, '3017620422003');
  assert.equal(merged[2].barcode, '7790070507105');
});

test('parseCatalogSources resolves single, multi, default and legacy source filters', () => {
  assert.deepEqual(parseCatalogSources(null), DEFAULT_ALL_SOURCES);
  assert.deepEqual(parseCatalogSources('all'), DEFAULT_ALL_SOURCES);
  assert.deepEqual(parseCatalogSources('openbeautyfacts'), ['openbeautyfacts']);
  assert.deepEqual(parseCatalogSources('openfoodfacts_ar,openproductsfacts,local'), [
    'openfoodfacts_ar',
    'openproductsfacts',
    'local',
  ]);
  assert.deepEqual(parseCatalogSources('food,beauty,invalid_source'), [
    'openfoodfacts_ar',
    'openbeautyfacts',
  ]);
  assert.deepEqual(parseCatalogSources('unknown_only'), DEFAULT_ALL_SOURCES);
});
