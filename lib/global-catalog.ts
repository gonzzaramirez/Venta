export type GlobalCatalogEntry = {
  barcode: string;
  name: string;
  brand: string | null;
  categoryHint: string | null;
  imageUrl?: string | null;
  source: string;
};

export type GlobalCatalogParseResult = {
  rows: GlobalCatalogEntry[];
  errors: Array<{ line: number; message: string }>;
};

export type CatalogSourceId =
  | 'openfoodfacts_ar'
  | 'openfoodfacts_world'
  | 'openbeautyfacts'
  | 'openproductsfacts'
  | 'gs1_ar'
  | 'local';

export type CatalogSourceSelection = 'all' | CatalogSourceId;

export type CatalogSourceMeta = {
  id: CatalogSourceId;
  label: string;
  host: string;
  description: string;
  barcodeOnly?: boolean;
};

export const CATALOG_SOURCES: readonly CatalogSourceMeta[] = [
  {
    id: 'openfoodfacts_ar',
    label: 'Open Food Facts AR',
    host: 'ar.openfoodfacts.org',
    description: 'Alimentos, bebidas y golosinas de Argentina',
  },
  {
    id: 'openfoodfacts_world',
    label: 'Open Food Facts Global',
    host: 'world.openfoodfacts.org',
    description: 'Catálogo mundial de alimentos y bebidas',
  },
  {
    id: 'openbeautyfacts',
    label: 'Open Beauty Facts',
    host: 'world.openbeautyfacts.org',
    description: 'Perfumería, higiene y cuidado personal',
  },
  {
    id: 'openproductsfacts',
    label: 'Open Products Facts',
    host: 'world.openproductsfacts.org',
    description: 'Limpieza, hogar y productos generales',
  },
  {
    id: 'gs1_ar',
    label: 'GS1 Argentina',
    host: 'gs1.org.ar',
    description: 'Consulta oficial por código GTIN/EAN (requiere API key)',
    barcodeOnly: true,
  },
  {
    id: 'local',
    label: 'Base local / SEPA',
    host: 'global_barcodes',
    description: 'Productos guardados en caché o importados de SEPA CSV',
  },
] as const;

const VALID_SOURCE_IDS = new Set<CatalogSourceId>(CATALOG_SOURCES.map((s) => s.id));

export const DEFAULT_ALL_SOURCES: CatalogSourceId[] = [
  'openfoodfacts_ar',
  'openbeautyfacts',
  'openproductsfacts',
  'gs1_ar',
];

/**
 * Resolves `?sources=...` or `?source=...` query params into a deduplicated list of CatalogSourceIds.
 */
export function parseCatalogSources(raw: string | null | undefined): CatalogSourceId[] {
  if (!raw || raw.trim() === '' || raw.trim().toLowerCase() === 'all') {
    return [...DEFAULT_ALL_SOURCES];
  }
  const tokens = raw
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);

  if (tokens.includes('all')) {
    return [...DEFAULT_ALL_SOURCES];
  }

  const mapped: CatalogSourceId[] = [];
  for (const token of tokens) {
    // Backwards-compatible aliases
    if (token === 'food') {
      if (!mapped.includes('openfoodfacts_ar')) mapped.push('openfoodfacts_ar');
      continue;
    }
    if (token === 'beauty') {
      if (!mapped.includes('openbeautyfacts')) mapped.push('openbeautyfacts');
      continue;
    }
    if (token === 'general') {
      if (!mapped.includes('openproductsfacts')) mapped.push('openproductsfacts');
      continue;
    }
    if (VALID_SOURCE_IDS.has(token as CatalogSourceId) && !mapped.includes(token as CatalogSourceId)) {
      mapped.push(token as CatalogSourceId);
    }
  }

  return mapped.length > 0 ? mapped : [...DEFAULT_ALL_SOURCES];
}

export type OnlineSearchScope = 'all' | 'food' | 'beauty' | 'general' | 'local';

export type RawOpenFactsProduct = {
  code?: string;
  product_name_es?: string;
  product_name?: string;
  brands?: string | string[];
  quantity?: string;
  categories?: string | string[];
  image_front_small_url?: string;
  image_front_url?: string;
  image_url?: string;
  image_small_url?: string;
};

function firstListValue(raw: string | string[] | undefined, maxLen: number): string | null {
  if (!raw) return null;
  const first = Array.isArray(raw) ? raw[0] : raw.split(',')[0];
  if (!first) return null;
  const cleaned = first.replace(/^[a-z]{2}:/i, '').replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : null;
}

/**
 * Normalizes an Open Food / Beauty / Products Facts (or Search-a-licious) item
 * into a clean GlobalCatalogEntry. Returns null if barcode or name is unusable.
 */
export function normalizeOpenFactsProduct(
  raw: RawOpenFactsProduct,
  source: string,
): GlobalCatalogEntry | null {
  const barcode = normalizeBarcode(raw.code);
  if (!barcode) return null;

  const baseName = (raw.product_name_es || raw.product_name || '').replace(/\s+/g, ' ').trim();
  if (!baseName) return null;

  const quantity = (raw.quantity ?? '').replace(/\s+/g, ' ').trim();
  const hasQty = quantity && !baseName.toLowerCase().includes(quantity.toLowerCase());
  const name = (hasQty ? `${baseName} ${quantity}` : baseName).slice(0, 140);
  const brand = firstListValue(raw.brands, 80);
  const categoryHint = firstListValue(raw.categories, 80);
  const imageUrl =
    (
      raw.image_front_small_url ||
      raw.image_front_url ||
      raw.image_small_url ||
      raw.image_url ||
      ''
    ).trim() || null;

  return {
    barcode,
    name,
    brand,
    categoryHint,
    imageUrl,
    source,
  };
}

/**
 * Merges and deduplicates entries by barcode, keeping the richest version
 * (preferring entries that have an imageUrl) and ranking results with photos
 * and Argentine 779 prefixes first.
 */
export function mergeAndRankCatalogEntries(lists: GlobalCatalogEntry[][]): GlobalCatalogEntry[] {
  const byBarcode = new Map<string, GlobalCatalogEntry>();

  for (const list of lists) {
    for (const item of list) {
      const existing = byBarcode.get(item.barcode);
      if (!existing) {
        byBarcode.set(item.barcode, item);
      } else {
        byBarcode.set(item.barcode, {
          ...existing,
          name: existing.name || item.name,
          brand: existing.brand ?? item.brand,
          categoryHint: existing.categoryHint ?? item.categoryHint,
          imageUrl: existing.imageUrl ?? item.imageUrl,
        });
      }
    }
  }

  return [...byBarcode.values()].sort((a, b) => {
    const scoreA = (a.imageUrl ? 2 : 0) + (a.barcode.startsWith('779') ? 1 : 0);
    const scoreB = (b.imageUrl ? 2 : 0) + (b.barcode.startsWith('779') ? 1 : 0);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return a.name.localeCompare(b.name, 'es');
  });
}

/**
 * Strips whitespace/punctuation and validates standard EAN/GTIN lengths (8 to 14 digits).
 */
export function normalizeBarcode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/[^0-9]/g, '');
  if (digits.length < 8 || digits.length > 14) return null;
  return digits;
}

/**
 * Built-in Argentine kiosk / almacén starter catalog (EAN-13 779...).
 * Seeded lazily into `global_barcodes` when the shared table is empty so
 * merchants can add products immediately without typing names or codes.
 */
export const AR_STARTER_CATALOG: GlobalCatalogEntry[] = [
  // Bebidas
  { barcode: '7790895000997', name: 'Coca-Cola Sabor Original 500 ml', brand: 'Coca-Cola', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7790895000430', name: 'Coca-Cola Sabor Original 1.5 L', brand: 'Coca-Cola', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7790895000782', name: 'Coca-Cola Sabor Original 2.25 L', brand: 'Coca-Cola', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7790895067532', name: 'Coca-Cola Sin Azúcares 500 ml', brand: 'Coca-Cola', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7790895001000', name: 'Sprite Lima Limón 500 ml', brand: 'Sprite', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7790895000454', name: 'Sprite Lima Limón 2.25 L', brand: 'Sprite', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7790895001017', name: 'Fanta Naranja 500 ml', brand: 'Fanta', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7791813420019', name: 'Pepsi Regular 500 ml', brand: 'Pepsi', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7791813420125', name: 'Pepsi Regular 2 L', brand: 'Pepsi', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7791813421016', name: '7Up Lima Limón 500 ml', brand: '7Up', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7791813555018', name: 'Paso de los Toros Pomelo 500 ml', brand: 'Paso de los Toros', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7790315000422', name: 'Agua Mineral Villavicencio Sin Gas 500 ml', brand: 'Villavicencio', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7790315000415', name: 'Agua Mineral Villavicencio Sin Gas 1.5 L', brand: 'Villavicencio', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7798062540014', name: 'Agua Saborizada Levité Naranja 500 ml', brand: 'Levité', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7798062540120', name: 'Agua Saborizada Levité Pomelo 1.5 L', brand: 'Levité', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7790895005527', name: 'Jugo Cepita Del Valle Naranja 200 ml', brand: 'Cepita', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7790895005534', name: 'Jugo Cepita Del Valle Manzana 1 L', brand: 'Cepita', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7791813004158', name: 'Gatorade Cool Blue 500 ml', brand: 'Gatorade', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7798113300017', name: 'Speed Unlimited Energizante 250 ml', brand: 'Speed', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7792798007493', name: 'Cerveza Quilmes Clásica Lata 473 ml', brand: 'Quilmes', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7792798001507', name: 'Cerveza Brahma Chopp Lata 473 ml', brand: 'Brahma', categoryHint: 'Bebidas', source: 'ar_starter' },
  { barcode: '7790290001209', name: 'Fernet Branca 750 ml', brand: 'Branca', categoryHint: 'Bebidas', source: 'ar_starter' },

  // Almacén
  { barcode: '7790070507105', name: 'Yerba Mate Taragüi Con Palo 500 g', brand: 'Taragüi', categoryHint: 'Almacén', source: 'ar_starter' },
  { barcode: '7790070507204', name: 'Yerba Mate Taragüi Con Palo 1 kg', brand: 'Taragüi', categoryHint: 'Almacén', source: 'ar_starter' },
  { barcode: '7793704000904', name: 'Yerba Mate Playadito Suave 500 g', brand: 'Playadito', categoryHint: 'Almacén', source: 'ar_starter' },
  { barcode: '7793704000911', name: 'Yerba Mate Playadito Suave 1 kg', brand: 'Playadito', categoryHint: 'Almacén', source: 'ar_starter' },
  { barcode: '7790387010015', name: 'Yerba Mate Rosamonte 500 g', brand: 'Rosamonte', categoryHint: 'Almacén', source: 'ar_starter' },
  { barcode: '7790150221013', name: 'Café La Virginia Molido Clásico 250 g', brand: 'La Virginia', categoryHint: 'Almacén', source: 'ar_starter' },
  { barcode: '7790150210017', name: 'Té La Virginia Saquitos 25 u', brand: 'La Virginia', categoryHint: 'Almacén', source: 'ar_starter' },
  { barcode: '7790040113404', name: 'Azúcar Ledesma Común Tipo A 1 kg', brand: 'Ledesma', categoryHint: 'Almacén', source: 'ar_starter' },
  { barcode: '7790070318015', name: 'Harina Pureza 0000 1 kg', brand: 'Pureza', categoryHint: 'Almacén', source: 'ar_starter' },
  { barcode: '7790070411716', name: 'Fideos Matarazzo Tirabuzón 500 g', brand: 'Matarazzo', categoryHint: 'Almacén', source: 'ar_starter' },
  { barcode: '7790070411600', name: 'Fideos Matarazzo Tallarín 500 g', brand: 'Matarazzo', categoryHint: 'Almacén', source: 'ar_starter' },
  { barcode: '7790070221117', name: 'Arroz Gallo Oro 1 kg', brand: 'Gallo', categoryHint: 'Almacén', source: 'ar_starter' },
  { barcode: '7790070011015', name: 'Aceite de Girasol Cocinero 900 ml', brand: 'Cocinero', categoryHint: 'Almacén', source: 'ar_starter' },
  { barcode: '7790580115104', name: 'Puré de Tomate Arcor 520 g', brand: 'Arcor', categoryHint: 'Almacén', source: 'ar_starter' },
  { barcode: '7794000006019', name: 'Mayonesa Hellmanns Clásica 250 g', brand: 'Hellmanns', categoryHint: 'Almacén', source: 'ar_starter' },
  { barcode: '7790070312013', name: 'Sal Fina Celusal Paquete 500 g', brand: 'Celusal', categoryHint: 'Almacén', source: 'ar_starter' },
  { barcode: '7790139000516', name: 'Pan Lactal Bimbo Blanco 350 g', brand: 'Bimbo', categoryHint: 'Almacén', source: 'ar_starter' },

  // Lácteos y Frescos
  { barcode: '7790742000105', name: 'Leche Entera La Serenísima Larga Vida 1 L', brand: 'La Serenísima', categoryHint: 'Lácteos', source: 'ar_starter' },
  { barcode: '7790742000204', name: 'Leche Descremada La Serenísima 1 L', brand: 'La Serenísima', categoryHint: 'Lácteos', source: 'ar_starter' },
  { barcode: '7790742123408', name: 'Manteca La Serenísima 200 g', brand: 'La Serenísima', categoryHint: 'Lácteos', source: 'ar_starter' },
  { barcode: '7790742150107', name: 'Dulce de Leche La Serenísima Clásico 400 g', brand: 'La Serenísima', categoryHint: 'Lácteos', source: 'ar_starter' },
  { barcode: '7790742330103', name: 'Yogur Bebible Yogurísimo Vainilla 900 g', brand: 'Yogurísimo', categoryHint: 'Lácteos', source: 'ar_starter' },
  { barcode: '7790742410102', name: 'Queso Untable Casancrem Clásico 290 g', brand: 'Casancrem', categoryHint: 'Lácteos', source: 'ar_starter' },

  // Golosinas y Snacks
  { barcode: '7790580123406', name: 'Alfajor Águila Minicake Clásico 70 g', brand: 'Águila', categoryHint: 'Golosinas', source: 'ar_starter' },
  { barcode: '7790580345204', name: 'Alfajor Bon o Bon Triple 60 g', brand: 'Arcor', categoryHint: 'Golosinas', source: 'ar_starter' },
  { barcode: '7790040928107', name: 'Alfajor Guaymallén Chocolate 38 g', brand: 'Guaymallén', categoryHint: 'Golosinas', source: 'ar_starter' },
  { barcode: '7790040928206', name: 'Alfajor Guaymallén Dulce de Leche 38 g', brand: 'Guaymallén', categoryHint: 'Golosinas', source: 'ar_starter' },
  { barcode: '7790040129702', name: 'Alfajor Jorgito Chocolate 55 g', brand: 'Jorgito', categoryHint: 'Golosinas', source: 'ar_starter' },
  { barcode: '7790580664008', name: 'Chocolate Cofler Block 38 g', brand: 'Cofler', categoryHint: 'Golosinas', source: 'ar_starter' },
  { barcode: '7790580251109', name: 'Turrón de Maní Arcor 25 g', brand: 'Arcor', categoryHint: 'Golosinas', source: 'ar_starter' },
  { barcode: '7790580419004', name: 'Chupetín Pico Dulce 24 g', brand: 'Lheritier', categoryHint: 'Golosinas', source: 'ar_starter' },
  { barcode: '7790040132504', name: 'Galletitas Oreo Original 118 g', brand: 'Oreo', categoryHint: 'Golosinas', source: 'ar_starter' },
  { barcode: '7790040119000', name: 'Galletitas Surtido Bagley 400 g', brand: 'Bagley', categoryHint: 'Golosinas', source: 'ar_starter' },
  { barcode: '7790040118201', name: 'Galletitas Criollitas Original 100 g', brand: 'Bagley', categoryHint: 'Golosinas', source: 'ar_starter' },
  { barcode: '7790040915206', name: 'Galletitas Don Satur Grasa 200 g', brand: 'Don Satur', categoryHint: 'Golosinas', source: 'ar_starter' },
  { barcode: '7790310980019', name: 'Papas Fritas Lays Clásicas 85 g', brand: 'Lays', categoryHint: 'Snacks', source: 'ar_starter' },
  { barcode: '7790310981108', name: 'Doritos Queso 85 g', brand: 'Doritos', categoryHint: 'Snacks', source: 'ar_starter' },
  { barcode: '7790310982204', name: 'Cheetos Queso 94 g', brand: 'Cheetos', categoryHint: 'Snacks', source: 'ar_starter' },
  { barcode: '7790310983300', name: 'Palitos Salados Pehuamar 100 g', brand: 'Pehuamar', categoryHint: 'Snacks', source: 'ar_starter' },

  // Limpieza y Perfumería
  { barcode: '7791290001015', name: 'Lavandina Ayudín Clásica 1 L', brand: 'Ayudín', categoryHint: 'Limpieza', source: 'ar_starter' },
  { barcode: '7791290002104', name: 'Detergente Magistral Limón 500 ml', brand: 'Magistral', categoryHint: 'Limpieza', source: 'ar_starter' },
  { barcode: '7791293022017', name: 'Jabón en Polvo Skip Baja Espuma 800 g', brand: 'Skip', categoryHint: 'Limpieza', source: 'ar_starter' },
  { barcode: '7790250001010', name: 'Papel Higiénico Higienol Hoja Simple 4 u', brand: 'Higienol', categoryHint: 'Limpieza', source: 'ar_starter' },
  { barcode: '7790250002109', name: 'Rollo de Cocina Sussex Clásico 3 u', brand: 'Sussex', categoryHint: 'Limpieza', source: 'ar_starter' },
  { barcode: '7791293041117', name: 'Desodorante Rexona Men Aerosol 150 ml', brand: 'Rexona', categoryHint: 'Perfumería', source: 'ar_starter' },
  { barcode: '7791293042213', name: 'Jabón de Tocador Dove Original 90 g', brand: 'Dove', categoryHint: 'Perfumería', source: 'ar_starter' },
  { barcode: '7791293043319', name: 'Pasta Dental Colgate Triple Acción 90 g', brand: 'Colgate', categoryHint: 'Perfumería', source: 'ar_starter' },
  { barcode: '7790520001108', name: 'Repelente Off! Family Aerosol 170 ml', brand: 'Off!', categoryHint: 'Kiosco', source: 'ar_starter' },
];

function detectDelimiter(headerLine: string): ',' | ';' | '|' | '\t' {
  const counts: Array<['|' | ';' | ',' | '\t', number]> = [
    ['|', (headerLine.match(/\|/g) ?? []).length],
    [';', (headerLine.match(/;/g) ?? []).length],
    [',', (headerLine.match(/,/g) ?? []).length],
    ['\t', (headerLine.match(/\t/g) ?? []).length],
  ];
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ',';
}

function parseDelimitedLines(text: string, delimiter: string): string[][] {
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

/**
 * Parses SEPA / Precios Claros `productos.csv` or any generic EAN catalog CSV
 * (supports `,`, `;`, `|`, and `\t` delimiters).
 */
export function parseGlobalCatalogCsv(
  text: string,
  defaultSource = 'sepa',
): GlobalCatalogParseResult {
  const firstLine = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
  const delimiter = detectDelimiter(firstLine);
  const matrix = parseDelimitedLines(text, delimiter);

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

  const barcodeIdx = col([
    'id_producto',
    'productos_ean',
    'codigo_barras',
    'ean',
    'ean13',
    'gtin',
    'barcode',
    'code',
    'codigo',
  ]);
  const nameIdx = col([
    'productos_descripcion',
    'descripcion',
    'nombre',
    'producto',
    'product_name_es',
    'product_name',
    'name',
  ]);
  const brandIdx = col(['productos_marca', 'marca', 'brands', 'brand']);
  const categoryIdx = col([
    'productos_categoria',
    'categoria',
    'rubro',
    'categories',
    'category_hint',
    'category',
  ]);
  const presentationIdx = col([
    'productos_presentacion',
    'presentacion',
    'quantity',
    'contenido',
  ]);
  const imageIdx = col(['imagen', 'image_url', 'image_front_small_url']);

  if (barcodeIdx === -1 || nameIdx === -1) {
    return {
      rows: [],
      errors: [
        {
          line: 1,
          message:
            'Faltan columnas obligatorias: código de barras (id_producto/codigo_barras/ean) y nombre (productos_descripcion/nombre).',
        },
      ],
    };
  }

  const dedup = new Map<string, GlobalCatalogEntry>();
  const errors: Array<{ line: number; message: string }> = [];

  for (let i = 1; i < matrix.length; i++) {
    const record = matrix[i];
    const line = i + 1;

    const barcode = normalizeBarcode(record[barcodeIdx]);
    if (!barcode) {
      errors.push({ line, message: 'Código de barras inválido o vacío.' });
      continue;
    }

    const baseName = (record[nameIdx] ?? '').replace(/\s+/g, ' ').trim();
    if (!baseName) {
      errors.push({ line, message: `Descripción vacía para ${barcode}.` });
      continue;
    }

    const presentation =
      presentationIdx >= 0 ? (record[presentationIdx] ?? '').replace(/\s+/g, ' ').trim() : '';
    const hasPresentation =
      presentation && !baseName.toLowerCase().includes(presentation.toLowerCase());
    const name = (hasPresentation ? `${baseName} ${presentation}` : baseName).slice(0, 140);

    const brand =
      brandIdx >= 0
        ? (record[brandIdx] ?? '').split(',')[0]?.replace(/\s+/g, ' ').trim().slice(0, 80) || null
        : null;
    const categoryHint =
      categoryIdx >= 0
        ? (record[categoryIdx] ?? '').split(',')[0]?.replace(/\s+/g, ' ').trim().slice(0, 80) || null
        : null;
    const imageUrl = imageIdx >= 0 ? (record[imageIdx] ?? '').trim() || null : null;

    if (!dedup.has(barcode)) {
      dedup.set(barcode, {
        barcode,
        name,
        brand,
        categoryHint,
        imageUrl,
        source: defaultSource,
      });
    }
  }

  return { rows: [...dedup.values()], errors };
}
