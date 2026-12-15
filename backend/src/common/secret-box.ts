import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

/** Encrypt small secrets for the database (AES-256-GCM, key derived from SESSION_SECRET and a purpose). */
const key = (purpose: string) => createHash('sha256').update(`${purpose}:${process.env.SESSION_SECRET ?? ''}`).digest();

export function seal(purpose: string, text: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(purpose), iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}

export function unseal(purpose: string, blob: string) {
  const [iv, tag, enc] = blob.split('.').map((s) => Buffer.from(s, 'base64'));
  const d = createDecipheriv('aes-256-gcm', key(purpose), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}
