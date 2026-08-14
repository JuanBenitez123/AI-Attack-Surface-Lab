import crypto from 'crypto';

// Integrity of bytes: a SHA-256 digest proves a file matches a digest. It says
// nothing about WHO produced that digest — it is only as trustworthy as the
// source of the digest it is compared against. This module deliberately exports
// nothing else; publisher authentication (signature verification) lives only in
// the patched apply path, so the vulnerable client cannot accidentally use it.
export function sha256Hex(bytes: Buffer): string {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}
