import { Manifest } from '../types';
import { sha256Hex } from '../crypto';
import { executeBundle } from './execute';
import * as state from './state';

// Apply a downloaded OTA bundle.
//
// The download is checked for INTEGRITY: recompute SHA-256 over the bytes and
// compare it to the digest in the manifest, so a truncated or corrupted transfer
// is rejected loudly. If the digest matches and the manifest advertises a
// version we are not already running, the bundle is applied — executed inside
// the OTA runtime and persisted as current.
//
// The manifest also carries a `signature` field, which this function does not
// consult.
export function applyDownloadedUpdate(manifest: Manifest, bundleBytes: Buffer): void {
  const hash = sha256Hex(bundleBytes);

  // Integrity of bytes: the file must match the digest the manifest advertises.
  if (hash !== manifest.hash) {
    state.setRejectReason('hash-mismatch');
    return;
  }

  // Skip re-applying the version we are already running.
  if (manifest.version === state.getAppliedVersion()) {
    return;
  }

  // Apply: execute the bundle inside the OTA runtime and record it as current.
  const ui = executeBundle(bundleBytes.toString('utf8'));
  state.setUi(ui);
  state.commitApplied(manifest.version, hash);
}
