import { createHmac, timingSafeEqual } from 'node:crypto';
import { connection, NextResponse } from 'next/server';

function verifySignature(
  secret: string,
  signatureHeader: string | null,
  requestId: string | null,
  dataId: string | null,
): boolean {
  if (!signatureHeader || !requestId || !dataId) return false;
  const parts = Object.fromEntries(
    signatureHeader.split(',').map((segment) => {
      const [k, v] = segment.trim().split('=');
      return [k, v ?? ''];
    }),
  );
  if (!parts.ts || !parts.v1) return false;

  const manifest = `id:${dataId};request-id:${requestId};ts:${parts.ts};`;
  const expected = createHmac('sha256', secret).update(manifest).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(parts.v1, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Webhook receiver for Mercado Pago Point / QR payment notifications.
 * Validates x-signature HMAC when MP_WEBHOOK_SECRET is configured.
 */
export async function POST(request: Request) {
  await connection();
  const url = new URL(request.url);
  let body: { type?: string; action?: string; data?: { id?: string | number } } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Payload inválido' }, { status: 400 });
  }

  const dataId = String(body.data?.id ?? url.searchParams.get('data.id') ?? '');
  const webhookSecret = process.env.MP_WEBHOOK_SECRET;
  if (webhookSecret) {
    const valid = verifySignature(
      webhookSecret,
      request.headers.get('x-signature'),
      request.headers.get('x-request-id'),
      dataId,
    );
    if (!valid) {
      return NextResponse.json({ error: 'Firma de webhook inválida' }, { status: 401 });
    }
  }

  return NextResponse.json({
    received: true,
    type: body.type ?? body.action ?? 'unknown',
    dataId: dataId || null,
  });
}
