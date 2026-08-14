import { UPDATE_ORIGIN } from '../config';
import { Manifest } from '../types';
import { applyDownloadedUpdate } from './apply';

// One OTA update cycle: fetch the manifest, download the bundle it points at, and
// hand both to the apply path. Used on startup and by POST /device/check-update.
export async function checkForUpdate(): Promise<void> {
  // 1. Fetch the current manifest from the update origin.
  const manifestRes = await fetch(`${UPDATE_ORIGIN}/manifest`);
  if (!manifestRes.ok) {
    throw new Error(`manifest fetch failed: ${manifestRes.status}`);
  }
  const manifest = (await manifestRes.json()) as Manifest;

  // 2. Resolve bundleUrl against the SAME origin we fetched the manifest from.
  //    (origin-relative — avoids any host-vs-container URL split.)
  const bundleUrl = new URL(manifest.bundleUrl, UPDATE_ORIGIN).toString();

  // 3. Download the raw bundle bytes.
  const bundleRes = await fetch(bundleUrl);
  if (!bundleRes.ok) {
    throw new Error(`bundle fetch failed: ${bundleRes.status}`);
  }
  const bundleBytes = Buffer.from(await bundleRes.arrayBuffer());

  // 4. Decide whether to apply it.
  applyDownloadedUpdate(manifest, bundleBytes);
}
