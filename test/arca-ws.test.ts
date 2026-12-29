import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  authorizeVoucherWithAfip,
  buildFecaesolicitarBody,
  buildTra,
  requestWsaaTicket,
  type AfipVoucherRequest,
  type WsaaTicket,
} from '../lib/arca-ws';

const ticket: WsaaTicket = {
  token: 'TOKEN-TEST',
  sign: 'SIGN-TEST',
  expiresAt: new Date('2026-12-30T01:00:00Z'),
};

function baseRequest(overrides: Partial<AfipVoucherRequest> = {}): AfipVoucherRequest {
  return {
    environment: 'homologacion',
    ticket,
    cuit: '20123456789',
    pointOfSale: 3,
    cbteTipo: 11,
    invoiceType: 'C',
    number: 1,
    date: new Date('2026-12-30T01:00:00Z'), // 2026-12-29 22:00 ART
    totalCents: 300_000,
    netCents: 300_000,
    vatCents: 0,
    customerDocType: 99,
    customerDocNumber: null,
    condicionIvaReceptorId: 5,
    associatedInvoice: null,
    ...overrides,
  };
}

test('buildTra arma el loginTicketRequest con servicio wsfe y vigencia de 10 minutos', () => {
  const now = Date.parse('2026-12-29T15:00:00Z');
  const tra = buildTra(now, 'wsfe');
  assert.ok(tra.includes('<service>wsfe</service>'));
  assert.ok(tra.includes(`<uniqueId>${Math.floor(now / 1000)}</uniqueId>`));
  assert.ok(tra.includes('2026-12-29T14:50:00.000Z'));
  assert.ok(tra.includes('2026-12-29T15:10:00.000Z'));
});

test('buildFecaesolicitarBody Factura C: sin IVA, con CondicionIVAReceptorId y fecha argentina', () => {
  const body = buildFecaesolicitarBody(baseRequest());
  // 2026-12-30T01:00Z en Argentina (UTC-3) todavía es 29/12/2026.
  assert.ok(body.includes('<ar:CbteFch>20261229</ar:CbteFch>'));
  assert.ok(body.includes('<ar:CbteTipo>11</ar:CbteTipo>'));
  assert.ok(body.includes('<ar:DocTipo>99</ar:DocTipo>'));
  assert.ok(body.includes('<ar:DocNro>0</ar:DocNro>'));
  assert.ok(body.includes('<ar:ImpNeto>3000.00</ar:ImpNeto>'));
  assert.ok(body.includes('<ar:ImpIVA>0.00</ar:ImpIVA>'));
  assert.ok(body.includes('<ar:CondicionIVAReceptorId>5</ar:CondicionIVAReceptorId>'));
  assert.ok(!body.includes('<ar:Iva>'), 'Factura C no discrimina IVA');
  assert.ok(
    body.indexOf('<ar:MonCotiz>1</ar:MonCotiz>') <
      body.indexOf('<ar:CondicionIVAReceptorId>'),
    'CondicionIVAReceptorId va después de MonCotiz',
  );
});

test('buildFecaesolicitarBody Factura A: discrimina IVA 21% y envía documento del receptor', () => {
  const body = buildFecaesolicitarBody(
    baseRequest({
      cbteTipo: 1,
      invoiceType: 'A',
      number: 11,
      totalCents: 121_000,
      netCents: 100_000,
      vatCents: 21_000,
      customerDocType: 80,
      customerDocNumber: '30123456789',
      condicionIvaReceptorId: 1,
    }),
  );
  assert.ok(body.includes('<ar:CbteTipo>1</ar:CbteTipo>'));
  assert.ok(body.includes('<ar:CbteDesde>11</ar:CbteDesde>'));
  assert.ok(body.includes('<ar:DocTipo>80</ar:DocTipo>'));
  assert.ok(body.includes('<ar:DocNro>30123456789</ar:DocNro>'));
  assert.ok(body.includes('<ar:ImpTotal>1210.00</ar:ImpTotal>'));
  assert.ok(body.includes('<ar:ImpNeto>1000.00</ar:ImpNeto>'));
  assert.ok(body.includes('<ar:ImpIVA>210.00</ar:ImpIVA>'));
  assert.ok(body.includes('<ar:CondicionIVAReceptorId>1</ar:CondicionIVAReceptorId>'));
  assert.ok(
    body.includes(
      '<ar:Iva><ar:AlicIva><ar:Id>5</ar:Id><ar:BaseImp>1000.00</ar:BaseImp><ar:Importe>210.00</ar:Importe></ar:AlicIva></ar:Iva>',
    ),
  );
});

test('buildFecaesolicitarBody Nota de Crédito B incluye CbtesAsoc de la factura original', () => {
  const body = buildFecaesolicitarBody(
    baseRequest({
      cbteTipo: 8,
      invoiceType: 'NC_B',
      number: 1,
      totalCents: 121_000,
      netCents: 100_000,
      vatCents: 21_000,
      associatedInvoice: { cbteTipo: 6, pointOfSale: 3, number: 42 },
    }),
  );
  assert.ok(body.includes('<ar:CbteTipo>8</ar:CbteTipo>'));
  assert.ok(
    body.includes(
      '<ar:CbtesAsoc><ar:CbteAsoc><ar:Tipo>6</ar:Tipo><ar:PtoVta>3</ar:PtoVta><ar:Nro>42</ar:Nro></ar:CbteAsoc></ar:CbtesAsoc>',
    ),
  );
  assert.ok(body.indexOf('<ar:CbtesAsoc>') < body.indexOf('<ar:Iva>'));
  assert.throws(
    () => buildFecaesolicitarBody(baseRequest({ cbteTipo: 8, invoiceType: 'NC_B' })),
    /comprobante asociado/,
  );
});

test('requestWsaaTicket firma el TRA y parsea token/sign/expiración de la respuesta WSAA', async () => {
  const originalFetch = globalThis.fetch;
  let capturedBody = '';
  let capturedUrl = '';
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    capturedUrl = String(url);
    capturedBody = String(init?.body ?? '');
    const inner =
      '<?xml version="1.0" encoding="UTF-8"?><loginTicketResponse version="1.0"><header><expirationTime>2026-12-30T01:00:00.000-03:00</expirationTime></header><credentials><token>TOKEN-123</token><sign>SIGN-XYZ</sign></credentials></loginTicketResponse>';
    const escaped = inner
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const xml = `<?xml version="1.0" encoding="utf-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body><loginCmsResponse xmlns="http://wsaa.view.sua.dvadac.desein.afip.gov"><loginCmsReturn>${escaped}</loginCmsReturn></loginCmsResponse></soapenv:Body></soapenv:Envelope>`;
    return new Response(xml, { status: 200, headers: { 'content-type': 'text/xml' } });
  }) as typeof fetch;

  try {
    // Certificado y clave de prueba (no son credenciales reales): solo se valida el flujo de firma.
    const forge = (await import('node-forge')).default;
    const keys = forge.pki.rsa.generateKeyPair(2048);
    const cert = forge.pki.createCertificate();
    cert.publicKey = keys.publicKey;
    cert.serialNumber = '01';
    cert.validity.notBefore = new Date('2026-01-01T00:00:00Z');
    cert.validity.notAfter = new Date('2028-01-01T00:00:00Z');
    cert.setSubject([{ name: 'commonName', value: 'test' }]);
    cert.setIssuer([{ name: 'commonName', value: 'test' }]);
    cert.sign(keys.privateKey, forge.md.sha256.create());
    const certPem = forge.pki.certificateToPem(cert);
    const privateKeyPem = forge.pki.privateKeyToPem(keys.privateKey);

    const result = await requestWsaaTicket({
      environment: 'homologacion',
      certPem,
      privateKeyPem,
    });
    assert.equal(capturedUrl, 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms');
    assert.ok(capturedBody.includes('<wsaa:loginCms>'));
    assert.ok(capturedBody.includes('<wsaa:in0>'));
    assert.equal(result.token, 'TOKEN-123');
    assert.equal(result.sign, 'SIGN-XYZ');
    assert.equal(result.expiresAt.toISOString(), '2026-12-30T04:00:00.000Z');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('authorizeVoucherWithAfip parsea CAE aprobado y vencimiento', async () => {
  const originalFetch = globalThis.fetch;
  let capturedBody = '';
  let capturedContentType = '';
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    capturedBody = String(init?.body ?? '');
    const headers = new Headers(init?.headers);
    capturedContentType = headers.get('content-type') ?? '';
    const xml = `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><FECAESolicitarResponse xmlns="http://ar.gov.afip.dif.FEV1/"><FECAESolicitarResult><FeCabResp><Cuit>20123456789</Cuit><PtoVta>3</PtoVta><CbteTipo>11</CbteTipo><Resultado>A</Resultado></FeCabResp><FeDetResp><FECAEDetResponse><Resultado>A</Resultado><CAE>12345678901234</CAE><CAEFchVto>20270108</CAEFchVto></FECAEDetResponse></FeDetResp></FECAESolicitarResult></FECAESolicitarResponse></soap:Body></soap:Envelope>`;
    return new Response(xml, { status: 200, headers: { 'content-type': 'application/soap+xml' } });
  }) as typeof fetch;

  try {
    const result = await authorizeVoucherWithAfip(baseRequest());
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.cae, '12345678901234');
      // 2027-01-08 23:59:59.999 ART = 2027-01-09T02:59:59.999Z
      assert.equal(result.caeExpiresAt.toISOString(), '2027-01-09T02:59:59.999Z');
    }
    assert.ok(
      capturedContentType.includes('action="http://ar.gov.afip.dif.FEV1/FECAESolicitar"'),
    );
    assert.ok(capturedBody.includes('<ar:CondicionIVAReceptorId>5</ar:CondicionIVAReceptorId>'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('authorizeVoucherWithAfip devuelve error legible si ARCA rechaza con observaciones', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><FECAESolicitarResponse xmlns="http://ar.gov.afip.dif.FEV1/"><FECAESolicitarResult><FeDetResp><FECAEDetResponse><Resultado>R</Resultado><Observaciones><Obs><Code>10016</Code><Msg>El numero o fecha del comprobante no se corresponde con el proximo a autorizar</Msg></Obs></Observaciones></FECAEDetResponse></FeDetResp></FECAESolicitarResult></FECAESolicitarResponse></soap:Body></soap:Envelope>`;
    return new Response(xml, { status: 200 });
  }) as typeof fetch;
  try {
    const result = await authorizeVoucherWithAfip(baseRequest());
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /10016/);
      assert.match(result.error, /proximo a autorizar/);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('authorizeVoucherWithAfip informa error de red/timeout sin romper', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error('network down');
  }) as typeof fetch;
  try {
    const result = await authorizeVoucherWithAfip(baseRequest());
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.error, /No se pudo conectar con ARCA/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
