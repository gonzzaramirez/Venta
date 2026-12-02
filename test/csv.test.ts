import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCatalogCsv, serializeCatalogCsv } from '../lib/csv';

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
