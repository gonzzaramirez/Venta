import forge from 'node-forge';
import { XMLParser } from 'fast-xml-parser';
import { type InvoiceType } from '@/lib/arca-rules';
import { argentinaDateKey, argentinaEndOfDay, shiftDateKey } from '@/lib/format';

export type ArcaApiEnvironment = 'homologacion' | 'produccion';

export type WsaaTicket = {
  token: string;
  sign: string;
  expiresAt: Date;
};

export type AfipVoucherRequest = {
  environment: ArcaApiEnvironment;
  ticket: WsaaTicket;
  cuit: string;
  pointOfSale: number;
  cbteTipo: number;
  invoiceType: InvoiceType;
  number: number;
  date: Date;
  totalCents: number;
  netCents: number;
  vatCents: number;
  customerDocType: number;
  customerDocNumber: string | null;
  /** Código CondicionIVAReceptorId de ARCA (1 RI, 4 Exento, 5 Consumidor Final, 6 Monotributo). */
  condicionIvaReceptorId: number;
  associatedInvoice?: {
    cbteTipo: number;
    pointOfSale: number;
    number: number;
  } | null;
};

export type AfipVoucherResult =
  | { ok: true; cae: string; caeExpiresAt: Date }
  | { ok: false; error: string };

const WSAA_URLS: Record<ArcaApiEnvironment, string> = {
  homologacion: 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms',
  produccion: 'https://wsaa.afip.gov.ar/ws/services/LoginCms',
};

const WSFE_URLS: Record<ArcaApiEnvironment, string> = {
  homologacion: 'https://wswhomo.afip.gov.ar/wsfev1/service.asmx',
  produccion: 'https://servicios1.afip.gov.ar/wsfev1/service.asmx',
};

const WSFE_NS = 'http://ar.gov.afip.dif.FEV1/';
const WSAA_NS = 'http://wsaa.view.sua.dvadac.desein.afip.gov';
const REQUEST_TIMEOUT_MS = 20_000;

const xmlParser = new XMLParser({
  ignoreAttributes: true,
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
});

function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function scalarText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return scalarText(value[0]);
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return scalarText(obj['#text'] ?? obj._ ?? '');
  }
  return '';
}

function asArray<T>(value: T | T[] | null | undefined): T[] {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

/** Busca una clave en cualquier nivel del árbol parseado (tolera prefijos/estructura SOAP). */
export function findKeyDeep(node: unknown, key: string): unknown {
  if (node === null || node === undefined || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findKeyDeep(item, key);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  const obj = node as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(obj, key)) return obj[key];
  for (const value of Object.values(obj)) {
    const found = findKeyDeep(value, key);
    if (found !== undefined) return found;
  }
  return undefined;
}

function collectAfipMessages(node: unknown, keys: ReadonlySet<string>): string[] {
  if (node === null || node === undefined || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap((item) => collectAfipMessages(item, keys));
  const out: string[] = [];
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (keys.has(key)) {
      for (const item of asArray(value)) {
        const code = scalarText(findKeyDeep(item, 'Code'));
        const msg = scalarText(findKeyDeep(item, 'Msg'));
        if (msg) out.push(code ? `(${code}) ${msg}` : msg);
      }
      continue;
    }
    out.push(...collectAfipMessages(value, keys));
  }
  return out;
}

function uniqueStrings(list: string[]): string[] {
  return [...new Set(list.map((s) => s.trim()).filter(Boolean))];
}

function extractSoapFault(parsed: unknown): string | null {
  const fault = findKeyDeep(parsed, 'Fault');
  if (!fault) return null;
  const faultCode = scalarText(findKeyDeep(fault, 'faultcode'));
  const faultString = scalarText(findKeyDeep(fault, 'faultstring'));
  if (!faultCode && !faultString) return 'ARCA devolvió un error SOAP.';
  return `${faultString || 'Error SOAP de ARCA'}${faultCode ? ` (${faultCode})` : ''}`;
}

async function postSoap(
  url: string,
  headers: Record<string, string>,
  body: string,
): Promise<{ status: number; text: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body,
      signal: controller.signal,
    });
    const text = await response.text();
    return { status: response.status, text };
  } catch (error) {
    const isAbort =
      error instanceof Error &&
      (error.name === 'AbortError' || error.message.toLowerCase().includes('aborted'));
    if (isAbort) {
      throw new Error('ARCA no respondió a tiempo (timeout). Intentá reintentar en unos segundos.');
    }
    throw new Error(
      `No se pudo conectar con ARCA: ${error instanceof Error ? error.message : 'error de red'}`,
    );
  } finally {
    clearTimeout(timer);
  }
}

/** Genera el Login Ticket Request (TRA) XML que se firma para pedir el TA al WSAA. */
export function buildTra(nowMs: number = Date.now(), service = 'wsfe'): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<loginTicketRequest version="1.0">
  <header>
    <uniqueId>${Math.floor(nowMs / 1000)}</uniqueId>
    <generationTime>${new Date(nowMs - 600_000).toISOString()}</generationTime>
    <expirationTime>${new Date(nowMs + 600_000).toISOString()}</expirationTime>
  </header>
  <service>${escapeXml(service)}</service>
</loginTicketRequest>`;
}

/** Firma el TRA con PKCS#7/CMS (SHA-256) y devuelve el CMS en base64 para `loginCms`. */
export function signTraCms(tra: string, certPem: string, privateKeyPem: string): string {
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(tra, 'utf8');
  p7.addCertificate(certPem);
  p7.addSigner({
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      // node-forge espera un Date real aunque los tipos lo declaren como string.
      { type: forge.pki.oids.signingTime, value: new Date() as unknown as string },
    ],
    certificate: certPem,
    digestAlgorithm: forge.pki.oids.sha256,
    key: privateKeyPem,
  });
  p7.sign();
  const der = forge.asn1.toDer(p7.toAsn1()).getBytes();
  return Buffer.from(der, 'binary').toString('base64');
}

/** Pide un Ticket de Acceso (TA) al WSAA de ARCA para el servicio `wsfe`. */
export async function requestWsaaTicket(input: {
  environment: ArcaApiEnvironment;
  certPem: string;
  privateKeyPem: string;
  now?: Date;
}): Promise<WsaaTicket> {
  const url = WSAA_URLS[input.environment];
  const tra = buildTra(input.now ? input.now.getTime() : Date.now(), 'wsfe');

  let cms: string;
  try {
    cms = signTraCms(tra, input.certPem, input.privateKeyPem);
  } catch (error) {
    throw new Error(
      `No se pudo firmar la solicitud WSAA con el certificado/clave cargados: ${
        error instanceof Error ? error.message : 'error de firma'
      }`,
    );
  }

  const envelope = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:wsaa="${WSAA_NS}">
  <soapenv:Header/>
  <soapenv:Body>
    <wsaa:loginCms>
      <wsaa:in0>${cms}</wsaa:in0>
    </wsaa:loginCms>
  </soapenv:Body>
</soapenv:Envelope>`;

  const { status, text } = await postSoap(
    url,
    { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: '""' },
    envelope,
  );
  const parsed = xmlParser.parse(text);

  const ret = findKeyDeep(parsed, 'loginCmsReturn');
  if (ret === undefined) {
    const fault = extractSoapFault(parsed);
    if (fault?.toLowerCase().includes('alreadyauthenticated')) {
      throw new Error(
        'AFIP ya tiene un ticket de acceso (TA) vigente para este certificado. Reutilizalo cuando esté guardado o esperá a que venza (hasta 12 h) para pedir uno nuevo.',
      );
    }
    throw new Error(fault ?? `WSAA respondió HTTP ${status} sin ticket de acceso.`);
  }

  const innerText = scalarText(ret);
  if (!innerText) throw new Error('WSAA devolvió una respuesta vacía.');
  const inner = xmlParser.parse(innerText);
  const loginTicket = findKeyDeep(inner, 'loginTicketResponse') ?? inner;
  const header = findKeyDeep(loginTicket, 'header') ?? loginTicket;
  const credentials = findKeyDeep(loginTicket, 'credentials') ?? loginTicket;

  const token = scalarText(findKeyDeep(credentials, 'token'));
  const sign = scalarText(findKeyDeep(credentials, 'sign'));
  const expirationRaw =
    scalarText(findKeyDeep(header, 'expirationTime')) ||
    scalarText(findKeyDeep(header, 'expirationtime'));
  const expiresAt = new Date(expirationRaw);

  if (!token || !sign || Number.isNaN(expiresAt.getTime())) {
    throw new Error('WSAA devolvió un ticket de acceso incompleto.');
  }

  return { token, sign, expiresAt };
}

function authXml(ticket: WsaaTicket, cuit: string): string {
  return `<ar:Auth><ar:Token>${escapeXml(ticket.token)}</ar:Token><ar:Sign>${escapeXml(
    ticket.sign,
  )}</ar:Sign><ar:Cuit>${escapeXml(cuit.replace(/\D/g, ''))}</ar:Cuit></ar:Auth>`;
}

async function callWsfe(
  operation: string,
  environment: ArcaApiEnvironment,
  bodyXml: string,
): Promise<{ status: number; text: string; parsed: unknown }> {
  const envelope = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://www.w3.org/2003/05/soap-envelope" xmlns:ar="${WSFE_NS}">
  <soapenv:Header/>
  <soapenv:Body>${bodyXml}</soapenv:Body>
</soapenv:Envelope>`;
  const { status, text } = await postSoap(
    WSFE_URLS[environment],
    {
      'Content-Type': `application/soap+xml; charset=utf-8; action="${WSFE_NS}${operation}"`,
    },
    envelope,
  );
  const parsed = xmlParser.parse(text);
  const fault = extractSoapFault(parsed);
  if (fault) throw new Error(`WSFEv1 ${operation}: ${fault}`);
  return { status, text, parsed };
}

/** Consulta `FECompUltimoAutorizado` en ARCA: último número emitido para PV + tipo de comprobante. */
export async function getLastVoucherFromAfip(input: {
  environment: ArcaApiEnvironment;
  ticket: WsaaTicket;
  cuit: string;
  pointOfSale: number;
  cbteTipo: number;
}): Promise<number> {
  const body = `<ar:FECompUltimoAutorizado>${authXml(input.ticket, input.cuit)}<ar:PtoVta>${input.pointOfSale}</ar:PtoVta><ar:CbteTipo>${input.cbteTipo}</ar:CbteTipo></ar:FECompUltimoAutorizado>`;
  const { parsed, status } = await callWsfe('FECompUltimoAutorizado', input.environment, body);
  const errors = uniqueStrings(collectAfipMessages(parsed, new Set(['Err'])));
  if (errors.length > 0) throw new Error(errors.join(' · '));

  const result = findKeyDeep(parsed, 'FECompUltimoAutorizadoResult') ?? parsed;
  const cbteNro = Number(scalarText(findKeyDeep(result, 'CbteNro')));
  if (!Number.isFinite(cbteNro)) {
    throw new Error(`AFIP no devolvió el último comprobante autorizado (HTTP ${status}).`);
  }
  return cbteNro;
}

function money(cents: number): string {
  return (Math.max(0, Math.round(cents)) / 100).toFixed(2);
}

function formatCbteDate(date: Date): string {
  return argentinaDateKey(date).replace(/-/g, '');
}

/** Arma el cuerpo SOAP de `FECAESolicitar` respetando el orden de campos vigente del WSFEv1. */
export function buildFecaesolicitarBody(input: AfipVoucherRequest): string {
  const isCreditNote = input.invoiceType.startsWith('NC_');
  const letter = input.invoiceType.replace('NC_', '');
  const isVatInvoice = letter !== 'C';
  if (isCreditNote && !input.associatedInvoice) {
    throw new Error('La nota de crédito requiere el comprobante asociado.');
  }

  const netCents = isVatInvoice ? input.netCents : input.totalCents;
  const vatCents = isVatInvoice ? input.vatCents : 0;
  const docNro = input.customerDocNumber
    ? Number(input.customerDocNumber.replace(/\D/g, ''))
    : 0;
  const condicionIvaReceptorId = input.condicionIvaReceptorId;

  const cbtesAsoc =
    isCreditNote && input.associatedInvoice
      ? `<ar:CbtesAsoc><ar:CbteAsoc><ar:Tipo>${input.associatedInvoice.cbteTipo}</ar:Tipo><ar:PtoVta>${input.associatedInvoice.pointOfSale}</ar:PtoVta><ar:Nro>${input.associatedInvoice.number}</ar:Nro></ar:CbteAsoc></ar:CbtesAsoc>`
      : '';

  const iva =
    isVatInvoice && vatCents > 0
      ? `<ar:Iva><ar:AlicIva><ar:Id>5</ar:Id><ar:BaseImp>${money(netCents)}</ar:BaseImp><ar:Importe>${money(vatCents)}</ar:Importe></ar:AlicIva></ar:Iva>`
      : '';

  return `<ar:FECAESolicitar>${authXml(input.ticket, input.cuit)}<ar:FeCAEReq><ar:FeCabReq><ar:CantReg>1</ar:CantReg><ar:PtoVta>${input.pointOfSale}</ar:PtoVta><ar:CbteTipo>${input.cbteTipo}</ar:CbteTipo></ar:FeCabReq><ar:FeDetReq><ar:FECAEDetRequest><ar:Concepto>1</ar:Concepto><ar:DocTipo>${input.customerDocType}</ar:DocTipo><ar:DocNro>${docNro}</ar:DocNro><ar:CbteDesde>${input.number}</ar:CbteDesde><ar:CbteHasta>${input.number}</ar:CbteHasta><ar:CbteFch>${formatCbteDate(input.date)}</ar:CbteFch><ar:ImpTotal>${money(input.totalCents)}</ar:ImpTotal><ar:ImpTotConc>0</ar:ImpTotConc><ar:ImpNeto>${money(netCents)}</ar:ImpNeto><ar:ImpOpEx>0</ar:ImpOpEx><ar:ImpTrib>0</ar:ImpTrib><ar:ImpIVA>${money(vatCents)}</ar:ImpIVA><ar:MonId>PES</ar:MonId><ar:MonCotiz>1</ar:MonCotiz><ar:CondicionIVAReceptorId>${condicionIvaReceptorId}</ar:CondicionIVAReceptorId>${cbtesAsoc}${iva}</ar:FECAEDetRequest></ar:FeDetReq></ar:FeCAEReq></ar:FECAESolicitar>`;
}

function parseAfipVoucherDate(raw: string, fallbackDate: Date): Date {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 8) {
    const key = `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
    if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
      const parsed = argentinaEndOfDay(key);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
  }
  return argentinaEndOfDay(shiftDateKey(argentinaDateKey(fallbackDate), 10));
}

/** Solicita el CAE de un comprobante por `FECAESolicitar` (o devuelve el rechazo/observaciones). */
export async function authorizeVoucherWithAfip(
  input: AfipVoucherRequest,
): Promise<AfipVoucherResult> {
  try {
    const body = buildFecaesolicitarBody(input);
    const { parsed } = await callWsfe('FECAESolicitar', input.environment, body);

    const result = findKeyDeep(parsed, 'FECAESolicitarResult') ?? parsed;
    const topErrors = uniqueStrings(collectAfipMessages(result, new Set(['Err'])));
    const detail =
      findKeyDeep(result, 'FECAEDetResponse') ??
      findKeyDeep(result, 'FECAEDetRequest') ??
      result;
    const detailObs = uniqueStrings(collectAfipMessages(detail, new Set(['Obs', 'Err'])));
    const resultado = scalarText(findKeyDeep(detail, 'Resultado'));
    const cae = scalarText(findKeyDeep(detail, 'CAE'));
    const caeFchVto = scalarText(findKeyDeep(detail, 'CAEFchVto'));

    if (resultado !== 'A' || !/^\d{14}$/.test(cae)) {
      const messages = uniqueStrings([...topErrors, ...detailObs]);
      return {
        ok: false,
        error:
          messages.length > 0
            ? `ARCA rechazó el comprobante: ${messages.join(' · ')}`
            : `ARCA no autorizó el comprobante (resultado ${resultado || 'vacío'}).`,
      };
    }

    return {
      ok: true,
      cae,
      caeExpiresAt: parseAfipVoucherDate(caeFchVto, input.date),
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'Error inesperado al solicitar el CAE a ARCA.',
    };
  }
}


