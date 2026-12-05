import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  parseCatalogCsv,
  parseStockCsv,
  serializeCatalogCsv,
  serializePurchaseListCsv,
  serializeSaleListCsv,
  serializeStockCsv,
} from '../lib/csv';

test('parseCatalogCsv parses semicolon Excel exports with Argentine decimal formatting', () => {
  const csv = `\uFEFFnombre;codigo_barras;categoria;precio_compra;precio_venta;stock;stock_minimo;unidad;venta_rapida
"Yerba Mate, 1 kg";7790070507105;Almacén;$2.100,50;$3.250,00;12;4;unit;si
Pan fresco;;Kiosco;1200;2000;3,5;1;kg;no
`;
  const parsed = parseCatalogCsv(csv);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].name, 'Yerba Mate, 1 kg');
  assert.equal(parsed.rows[0].purchasePriceCents, 210050);
  assert.equal(parsed.rows[0].salePriceCents, 325000);
  assert.equal(parsed.rows[0].quickSale, true);
  assert.equal(parsed.rows[1].unit, 'kg');
  assert.equal(parsed.rows[1].stockQuantity, 3.5);
});

test('serializeCatalogCsv round-trips cleanly back through parseCatalogCsv', () => {
  const input = [
    {
      name: 'Alfajor triple "Clásico"',
      barcode: '7790000000099',
      categoryName: 'Golosinas',
      purchasePriceCents: 70000,
      salePriceCents: 120000,
      stockQuantity: 20,
      minStockQuantity: 5,
      unit: 'unit' as const,
      quickSale: true,
    },
  ];
  const serialized = serializeCatalogCsv(input);
  const parsed = parseCatalogCsv(serialized);
  assert.equal(parsed.errors.length, 0);
  assert.deepEqual(parsed.rows, input);
});

test('parseCatalogCsv reports missing required headers and invalid lines', () => {
  const badHeaders = parseCatalogCsv('titulo,costo\nAlgo,100');
  assert.equal(badHeaders.rows.length, 0);
  assert.equal(badHeaders.errors.length, 1);

  const badRow = parseCatalogCsv('nombre,precio_venta\n,100\nCoca,abc\nSprite,1500');
  assert.equal(badRow.rows.length, 1);
  assert.equal(badRow.errors.length, 2);
  assert.equal(badRow.rows[0].name, 'Sprite');
});

test('serializeSaleListCsv and serializePurchaseListCsv include barcodes and suggested order quantities', () => {
  const sample = [
    {
      barcode: '7790895000997',
      name: 'Coca-Cola 500 ml',
      categoryName: 'Bebidas',
      purchasePriceCents: 120000,
      salePriceCents: 180000,
      stockQuantity: 2,
      minStockQuantity: 6,
      unit: 'unit' as const,
    },
    {
      barcode: '7790070507105',
      name: 'Yerba Mate 500 g',
      categoryName: 'Almacén',
      purchasePriceCents: 210000,
      salePriceCents: 290000,
      stockQuantity: 10,
      minStockQuantity: 4,
      unit: 'unit' as const,
    },
  ];

  const saleCsv = serializeSaleListCsv(sample);
  assert.ok(saleCsv.includes('codigo_barras,nombre,categoria,precio_venta,stock,unidad'));
  assert.ok(saleCsv.includes('7790895000997,Coca-Cola 500 ml,Bebidas,1800.00,2,unit'));
  assert.ok(!saleCsv.includes('1200.00'));

  const purchaseCsv = serializePurchaseListCsv(sample);
  assert.ok(
    purchaseCsv.includes(
      'codigo_barras,nombre,categoria,precio_compra,stock,stock_minimo,sugerido_pedir,unidad',
    ),
  );
  assert.ok(purchaseCsv.includes('7790895000997,Coca-Cola 500 ml,Bebidas,1200.00,2,6,4,unit'));
  assert.ok(purchaseCsv.includes('7790070507105,Yerba Mate 500 g,Almacén,2100.00,10,4,0,unit'));
});

test('serializeStockCsv round-trips through parseStockCsv and supports delta mode', () => {
  const stockCsv = serializeStockCsv([
    {
      barcode: '7790895000997',
      name: 'Coca-Cola 500 ml',
      stockQuantity: 18,
      minStockQuantity: 6,
      unit: 'unit',
    },
  ]);

  const parsedAbs = parseStockCsv(stockCsv);
  assert.equal(parsedAbs.errors.length, 0);
  assert.equal(parsedAbs.rows.length, 1);
  assert.deepEqual(parsedAbs.rows[0], {
    barcode: '7790895000997',
    mode: 'absolute',
    quantity: 18,
    minStockQuantity: 6,
  });

  const deltaCsv = 'codigo_barras;ajuste\n7790895000997;+12\n7790070507105;-2\n;5\n';
  const parsedDelta = parseStockCsv(deltaCsv);
  assert.equal(parsedDelta.errors.length, 1);
  assert.equal(parsedDelta.rows.length, 2);
  assert.equal(parsedDelta.rows[0].mode, 'delta');
  assert.equal(parsedDelta.rows[0].quantity, 12);
  assert.equal(parsedDelta.rows[1].quantity, -2);
});
