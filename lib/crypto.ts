import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';

function resolveEncryptionKey(): Buffer {
  const secret =
    process.env.INTEGRATION_ENCRYPTION_KEY ??
    process.env.AUTH_SECRET ??
    (process.env.NODE_ENV !== 'production' ? 'venta-dev-only-encryption-secret' : '');

  if (!secret) {
    throw new Error(
      'Falta INTEGRATION_ENCRYPTION_KEY (o AUTH_SECRET) para cifrar credenciales en producción.',
    );
  }
  return createHash('sha256').update(secret).digest();
}

/**
 * Encrypts sensitive strings (ARCA certificates, MP OAuth tokens) using AES-256-GCM.
 * Output format: base64(iv).base64(authTag).base64(ciphertext)
 */
export function encryptSecret(plaintext: string): string {
  const key = resolveEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${authTag.toString('base64')}.${encrypted.toString('base64')}`;
}

export function decryptSecret(payload: string): string {
  const parts = payload.split('.');
  if (parts.length !== 3) throw new Error('Formato de secreto cifrado inválido');
  const [ivB64, tagB64, dataB64] = parts;
  const key = resolveEncryptionKey();
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}
