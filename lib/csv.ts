import type { ProductUnit } from '@/lib/pos';

export type CatalogCsvRow = {
  name: string;
  barcode: string | null;
  categoryName: string | null;
  purchasePriceCents: number;
  salePriceCents: number;
  stockQuantity: number;
  minStockQuantity: number;
  unit: ProductUnit;
  quickSale: boolean;
};

export type CatalogCsvParseResult = {
  rows: CatalogCsvRow[];
  errors: Array<{ line: number; message: string }>;
};

export const CATALOG_CSV_HEADERS = [
  'nombre',
  'codigo_barras',
  'categoria',
  'precio_compra',
  'precio_venta',
  'stock',
  'stock_minimo',
  'unidad',
  'venta_rapida',
] as const;

export const CATALOG_CSV_TEMPLATE = `\uFEFF${CATALOG_CSV_HEADERS.join(',')}
"Coca-Cola 500 ml",7790895000997,Bebidas,1200,1800,24,6,unit,si
"Yerba mate 500 g",7790070507105,Almacén,2100,2900,12,4,unit,no
"Pan fresco", ,Kiosco,1400,2200,5,1,kg,si
`;

function detectDelimiter(headerLine: string): ',' | ';' {
  const commas = (headerLine.match(/,/g) ?? []).length;
  const semicolons = (headerLine.match(/;/g) ?? []).length;
  return semicolons > commas ? ';' : ',';
}

function parseCsvLines(text: string, delimiter: ',' | ';'): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }
  return rows;
}

function normalizeHeader(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

function parseNumber(raw: string | undefined): number | null {
  if (!raw || !raw.trim()) return 0;
  // Support "1.200,50" or "1200.50" or "1200,50"
  let cleaned = raw.trim().replace(/\$/g, '').replace(/\s+/g, '');
  if (cleaned.includes(',') && cleaned.includes('.')) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else {
    cleaned = cleaned.replace(',', '.');
  }
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function parseUnit(raw: string | undefined): ProductUnit {
  const normalized = normalizeHeader(raw ?? '');
  if (normalized === 'kg' || normalized === 'kilo' || normalized === 'kilos') return 'kg';
  if (normalized === 'gram' || normalized === 'gramo' || normalized === 'gramos' || normalized === 'g')
    return 'gram';
  if (normalized === 'liter' || normalized === 'litro' || normalized === 'litros' || normalized === 'l')
    return 'liter';
  return 'unit';
}

function parseBoolean(raw: string | undefined): boolean {
  const normalized = normalizeHeader(raw ?? '');
  return normalized === 'si' || normalized === 'true' || normalized === '1' || normalized === 'yes';
}

export function parseCatalogCsv(text: string): CatalogCsvParseResult {
  const firstLine = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
  const delimiter = detectDelimiter(firstLine);
  const matrix = parseCsvLines(text, delimiter);

  if (matrix.length < 2) {
    return {
      rows: [],
      errors: [{ line: 1, message: 'El archivo debe incluir encabezado y al menos un producto.' }],
    };
  }

  const headerIndex = new Map<string, number>();
  matrix[0].forEach((col, index) => {
    headerIndex.set(normalizeHeader(col), index);
  });

  const col = (aliases: string[]) => {
    for (const alias of aliases) {
      const idx = headerIndex.get(alias);
      if (idx !== undefined) return idx;
    }
    return -1;
  };

  const nameIdx = col(['nombre', 'producto', 'name']);
  const barcodeIdx = col(['codigo_barras', 'codigo', 'barcode', 'ean']);
  const categoryIdx = col(['categoria', 'category', 'rubro']);
  const purchaseIdx = col(['precio_compra', 'costo', 'compra', 'purchase_price']);
  const saleIdx = col(['precio_venta', 'precio', 'venta', 'sale_price']);
  const stockIdx = col(['stock', 'cantidad', 'stock_inicial', 'quantity']);
  const minStockIdx = col(['stock_minimo', 'minimo', 'min_stock']);
  const unitIdx = col(['unidad', 'unit']);
  const quickIdx = col(['venta_rapida', 'rapida', 'quick_sale']);

  if (nameIdx === -1 || saleIdx === -1) {
    return {
      rows: [],
      errors: [
        {
          line: 1,
          message: 'Faltan columnas obligatorias: "nombre" y "precio_venta".',
        },
      ],
    };
  }

  const rows: CatalogCsvRow[] = [];
  const errors: Array<{ line: number; message: string }> = [];

  for (let i = 1; i < matrix.length; i++) {
    const record = matrix[i];
    const line = i + 1;

    const name = (record[nameIdx] ?? '').trim();
    if (!name) {
      errors.push({ line, message: 'Nombre vacío.' });
      continue;
    }
    if (name.length > 120) {
      errors.push({ line, message: 'Nombre demasiado largo (máx. 120 caracteres).' });
      continue;
    }

    const salePrice = parseNumber(record[saleIdx]);
    if (salePrice === null || salePrice < 0) {
      errors.push({ line, message: `Precio de venta inválido para "${name}".` });
      continue;
    }

    const purchasePrice = purchaseIdx >= 0 ? parseNumber(record[purchaseIdx]) : 0;
    if (purchasePrice === null || purchasePrice < 0) {
      errors.push({ line, message: `Precio de compra inválido para "${name}".` });
      continue;
    }

    const stock = stockIdx >= 0 ? parseNumber(record[stockIdx]) : 0;
    if (stock === null || stock < 0) {
      errors.push({ line, message: `Stock inválido para "${name}".` });
      continue;
    }

    const minStock = minStockIdx >= 0 ? parseNumber(record[minStockIdx]) : 0;
    if (minStock === null || minStock < 0) {
      errors.push({ line, message: `Stock mínimo inválido para "${name}".` });
      continue;
    }

    const barcode = barcodeIdx >= 0 ? (record[barcodeIdx] ?? '').trim() || null : null;
    if (barcode && barcode.length > 64) {
      errors.push({ line, message: `Código de barras demasiado largo para "${name}".` });
      continue;
    }

    const categoryName = categoryIdx >= 0 ? (record[categoryIdx] ?? '').trim() || null : null;

    rows.push({
      name,
      barcode,
      categoryName,
      purchasePriceCents: Math.round(purchasePrice * 100),
      salePriceCents: Math.round(salePrice * 100),
      stockQuantity: Math.round(stock * 1000) / 1000,
      minStockQuantity: Math.round(minStock * 1000) / 1000,
      unit: unitIdx >= 0 ? parseUnit(record[unitIdx]) : 'unit',
      quickSale: quickIdx >= 0 ? parseBoolean(record[quickIdx]) : false,
    });
  }

  return { rows, errors };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeCatalogCsv(rows: CatalogCsvRow[]): string {
  const lines = [
    CATALOG_CSV_HEADERS.join(','),
    ...rows.map((row) =>
      [
        escapeCsvCell(row.name),
        escapeCsvCell(row.barcode ?? ''),
        escapeCsvCell(row.categoryName ?? ''),
        escapeCsvCell((row.purchasePriceCents / 100).toFixed(2)),
        escapeCsvCell((row.salePriceCents / 100).toFixed(2)),
        escapeCsvCell(row.stockQuantity),
        escapeCsvCell(row.minStockQuantity),
        escapeCsvCell(row.unit),
        escapeCsvCell(row.quickSale ? 'si' : 'no'),
      ].join(','),
    ),
  ];
  return `\uFEFF${lines.join('\n')}\n`;
}

export type CatalogExportPreset = 'completo' | 'venta' | 'compra' | 'stock';

export function serializeSaleListCsv(
  rows: Array<{
    barcode: string | null;
    name: string;
    categoryName: string | null;
    salePriceCents: number;
    stockQuantity: number;
    unit: ProductUnit;
  }>,
): string {
  const headers = ['codigo_barras', 'nombre', 'categoria', 'precio_venta', 'stock', 'unidad'];
  const lines = [
    headers.join(','),
    ...rows.map((row) =>
      [
        escapeCsvCell(row.barcode ?? ''),
        escapeCsvCell(row.name),
        escapeCsvCell(row.categoryName ?? ''),
        escapeCsvCell((row.salePriceCents / 100).toFixed(2)),
        escapeCsvCell(row.stockQuantity),
        escapeCsvCell(row.unit),
      ].join(','),
    ),
  ];
  return `\uFEFF${lines.join('\n')}\n`;
}

export function serializePurchaseListCsv(
  rows: Array<{
    barcode: string | null;
    name: string;
    categoryName: string | null;
    purchasePriceCents: number;
    stockQuantity: number;
    minStockQuantity: number;
    unit: ProductUnit;
  }>,
): string {
  const headers = [
    'codigo_barras',
    'nombre',
    'categoria',
    'precio_compra',
    'stock',
    'stock_minimo',
    'sugerido_pedir',
    'unidad',
  ];
  const lines = [
    headers.join(','),
    ...rows.map((row) => {
      const deficit = Math.max(0, row.minStockQuantity - row.stockQuantity);
      const suggested =
        deficit > 0
          ? Math.round(deficit * 1000) / 1000
          : row.stockQuantity <= row.minStockQuantity && row.minStockQuantity > 0
            ? row.minStockQuantity
            : 0;
      return [
        escapeCsvCell(row.barcode ?? ''),
        escapeCsvCell(row.name),
        escapeCsvCell(row.categoryName ?? ''),
        escapeCsvCell((row.purchasePriceCents / 100).toFixed(2)),
        escapeCsvCell(row.stockQuantity),
        escapeCsvCell(row.minStockQuantity),
        escapeCsvCell(suggested),
        escapeCsvCell(row.unit),
      ].join(',');
    }),
  ];
  return `\uFEFF${lines.join('\n')}\n`;
}

export function serializeStockCsv(
  rows: Array<{
    barcode: string | null;
    name: string;
    stockQuantity: number;
    minStockQuantity: number;
    unit: ProductUnit;
  }>,
): string {
  const headers = ['codigo_barras', 'nombre', 'stock', 'stock_minimo', 'unidad'];
  const lines = [
    headers.join(','),
    ...rows.map((row) =>
      [
        escapeCsvCell(row.barcode ?? ''),
        escapeCsvCell(row.name),
        escapeCsvCell(row.stockQuantity),
        escapeCsvCell(row.minStockQuantity),
        escapeCsvCell(row.unit),
      ].join(','),
    ),
  ];
  return `\uFEFF${lines.join('\n')}\n`;
}

export type StockCsvRow = {
  barcode: string;
  mode: 'absolute' | 'delta';
  quantity: number;
  minStockQuantity: number | null;
};

export type StockCsvParseResult = {
  rows: StockCsvRow[];
  errors: Array<{ line: number; message: string }>;
};

export const STOCK_CSV_TEMPLATE = `\uFEFFcodigo_barras,nombre,stock,stock_minimo
7790895000997,"Coca-Cola 500 ml",24,6
7790070507105,"Yerba Mate Taragüi 500 g",12,4
`;

export function parseStockCsv(text: string): StockCsvParseResult {
  const firstLine = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
  const delimiter = detectDelimiter(firstLine);
  const matrix = parseCsvLines(text, delimiter);

  if (matrix.length < 2) {
    return {
      rows: [],
      errors: [{ line: 1, message: 'El archivo debe incluir encabezado y al menos una fila.' }],
    };
  }

  const headerIndex = new Map<string, number>();
  matrix[0].forEach((col, index) => {
    headerIndex.set(normalizeHeader(col), index);
  });

  const col = (aliases: string[]) => {
    for (const alias of aliases) {
      const idx = headerIndex.get(alias);
      if (idx !== undefined) return idx;
    }
    return -1;
  };

  const barcodeIdx = col(['codigo_barras', 'codigo', 'barcode', 'ean', 'gtin']);
  const deltaIdx = col(['ajuste', 'delta', 'ingreso', 'cantidad_a_sumar', 'sumar']);
  const stockIdx = col(['stock', 'cantidad', 'stock_final', 'quantity']);
  const minStockIdx = col(['stock_minimo', 'minimo', 'min_stock']);

  if (barcodeIdx === -1 || (stockIdx === -1 && deltaIdx === -1)) {
    return {
      rows: [],
      errors: [
        {
          line: 1,
          message: 'Faltan columnas obligatorias: "codigo_barras" y "stock" (o "ajuste").',
        },
      ],
    };
  }

  const mode: 'absolute' | 'delta' = deltaIdx >= 0 ? 'delta' : 'absolute';
  const valueIdx = deltaIdx >= 0 ? deltaIdx : stockIdx;
  const rows: StockCsvRow[] = [];
  const errors: Array<{ line: number; message: string }> = [];

  for (let i = 1; i < matrix.length; i++) {
    const record = matrix[i];
    const line = i + 1;
    const barcode = (record[barcodeIdx] ?? '').trim();
    if (!barcode) {
      errors.push({ line, message: 'Código de barras vacío.' });
      continue;
    }
    if (barcode.length > 64) {
      errors.push({ line, message: 'Código de barras demasiado largo.' });
      continue;
    }

    const rawVal = (record[valueIdx] ?? '').trim();
    if (!rawVal) {
      errors.push({ line, message: `Cantidad vacía para código ${barcode}.` });
      continue;
    }
    const quantity = parseNumber(rawVal);
    if (quantity === null || (mode === 'absolute' && quantity < 0)) {
      errors.push({ line, message: `Cantidad inválida para código ${barcode}.` });
      continue;
    }

    let minStockQuantity: number | null = null;
    if (minStockIdx >= 0 && (record[minStockIdx] ?? '').trim() !== '') {
      const parsedMin = parseNumber(record[minStockIdx]);
      if (parsedMin === null || parsedMin < 0) {
        errors.push({ line, message: `Stock mínimo inválido para código ${barcode}.` });
        continue;
      }
      minStockQuantity = Math.round(parsedMin * 1000) / 1000;
    }

    rows.push({
      barcode,
      mode,
      quantity: Math.round(quantity * 1000) / 1000,
      minStockQuantity,
    });
  }

  return { rows, errors };
}
