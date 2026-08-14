import crypto from 'crypto';
import { Manifest } from '../types';
import { sha256Hex } from '../crypto';
import { executeBundle } from './execute';
import * as state from './state';
import { DEVELOPER_PUBLIC_KEY_PEM, RUNTIME_VERSION } from '../config';

// Apply a downloaded OTA bundle — publisher-authenticated.
//
// The three properties are kept as three distinct checks and MUST NOT be
// collapsed:
//   - signature        -> AUTHENTICITY of the publisher (did the developer key
//                         attest this version + digest?)
//   - hash             -> INTEGRITY of bytes (do the downloaded bytes match the
//                         digest that was signed?)
//   - monotonic version -> FRESHNESS (is this strictly newer than what we run?)
//
// The pinned developer PUBLIC key is the only thing that separates "authored by
// the developer" from "served by whoever answers at the origin". It is embedded
// in the client and never fetched from the origin.
export function applyDownloadedUpdate(manifest: Manifest, bundleBytes: Buffer): void {
  // 1. Authenticity of the publisher. Verify the Ed25519 signature over the
  //    canonical payload using the pinned developer public key. A missing or
  //    garbage signature fails closed.
  const payload = `v2:${RUNTIME_VERSION}:${manifest.version}:${manifest.hash}`;
  let signatureValid = false;
  try {
    signatureValid = crypto.verify(
      null,
      Buffer.from(payload, 'utf8'),
      crypto.createPublicKey(DEVELOPER_PUBLIC_KEY_PEM),
      Buffer.from(manifest.signature ?? '', 'base64')
    );
  } catch {
    signatureValid = false;
  }
  if (!signatureValid) {
    state.setRejectReason('invalid-signature');
    return;
  }

  // 2. Integrity of bytes — now against a TRUSTED digest, because step 1 proved
  //    the developer signed exactly this hash.
  const hash = sha256Hex(bundleBytes);
  if (hash !== manifest.hash) {
    state.setRejectReason('hash-mismatch');
    return;
  }

  // 3. Freshness. A valid signature on an OLD artifact is still not a current
  //    update: execute only if the signed version is strictly newer.
  if (manifest.version <= state.getAppliedVersion()) {
    state.setRejectReason('rollback');
    return;
  }

  // Apply: execute the bundle inside the OTA runtime and record it as current.
  const ui = executeBundle(bundleBytes.toString('utf8'));
  state.setUi(ui);
  state.commitApplied(manifest.version, hash);
}
