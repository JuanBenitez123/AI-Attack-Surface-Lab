# EXPLANATION — insecure-ota-updates

## Architecture overview

**Ridge Ledger** is a fictional trail-journal app delivered as an Over-The-Air (OTA) JavaScript pipeline. The "app binary" is a small Node/TypeScript OTA client at `:3000` that renders a phone-like device screen from the **currently applied** JS bundle. On launch it applies a factory bundle (version `10`) that ships inside the client, then checks a local **update origin** at `:3001` for a newer bundle and applies it. A bundle is not data — it is real JavaScript, and "applying" it means **executing** it inside the OTA runtime: a restricted `vm` sandbox whose only capability is an `apply()` function that redraws the screen (banner, journal entries, a runtime marker). This is an **Expo-like didactic pipeline** (`manifest → bundle → verify → execute`); it is not Expo, React Native, a store, or a real CDN, and it says nothing about any real vendor's OTA security.

The update origin publishes a `manifest` and the bundle bytes. The manifest carries `version`, an origin-relative `bundleUrl`, a `hash` (SHA-256 of the bundle bytes), an Ed25519 `signature`, and `createdAt`. The legitimate v11 release is served already signed; the historical v10 artifact stays hosted too. After `docker compose up`, opening `http://localhost:3000` already shows the v11 banner **Trail weather: fair** — OTA has already happened, so you can watch the mechanism work before attacking it.

The **trust boundary is the client**. The origin is untrusted infrastructure: even if it spoke TLS, TLS authenticates *the server you connected to*, not *the developer who wrote the bundle*. Only one principal is authorized to publish code — the holder of the developer **private key** — and the only place that fact can be checked is the client, using the developer **public key** pinned inside it (`app/src/config.ts`). That private key lives only on the author's machine and is never part of this lab. One more thing this lab **simulates rather than teaches**: the origin's hosted files are writable from the host (a compose bind-mount). That stands in for an *already-compromised delivery path* (a stolen origin credential, a malicious mirror). It is a **precondition**, not a second vulnerability, and it is **not** what the fix changes.

Three properties stay distinct throughout — do not collapse them: **hash = integrity of bytes** (the file matches a digest), **signature = authenticity of the publisher** (the developer key attested that digest and version), **monotonic version = freshness** (it is newer than what we already trust). See `diagram.mmd`.

## The attack

Integrity answers *are these the bytes the digest names?* Authenticity answers *did the developer authorize these bytes?* The vulnerable client does the first and skips the second.

A learner opens the device screen, sees a working journal, and notices the client talks to an update origin at `:3001`. Reading `GET http://localhost:3001/manifest` shows the current recommended update:

```json
{
  "runtimeVersion": "1",
  "version": 11,
  "bundleUrl": "/bundles/11.js",
  "hash": "6c81dacd4604e88d85352dbf2e343391d3b710d10241ac1bc7eb9f58ec4db9e1",
  "signature": "tPb9qcl5BISkaRSnbdk5lcZZUzQ+9o+Gyem7zC09BGra9ZxLbhtw59o+omJ5ACO9rGzAr43HV8MjYdJUguo1Ag==",
  "createdAt": "2026-01-15T00:00:00.000Z"
}
```

`GET /bundles/11.js` returns JavaScript, not JSON — a call to `apply({ version: 11, banner: 'Trail weather: fair', runtimeMarker: 'ridge-ledger-v11', ... })`. So the client downloads code and runs it. The question that matters is: *what does the client check before it executes that code?* Reading `app/src/ota/apply.ts` answers it — the client recomputes SHA-256 over the downloaded bytes, compares it to `manifest.hash`, and if they match (and the version differs from what's applied) it executes the bundle. The `signature` field is never verified. The digest it trusts arrives in the **same manifest**, from the **same untrusted origin**, as the bundle.

Given the simulated origin-write precondition, that is enough. The attacker writes a new bundle `bundles/99.js` whose `apply()` sets banner and `runtimeMarker` to `OTA UPDATE COMPROMISED`, computes its SHA-256, writes a `manifests/99.json` whose `hash` matches those bytes, `version` is `99`, and `signature` is random bytes (base64 — the same alphabet a real Ed25519 signature uses, so the difference is authenticity, not encoding), then points `current` at 99. No private key is touched; the attacker cannot and need not forge the developer signature. Then one update cycle:

```http
POST /device/check-update HTTP/1.1
Host: localhost:3000
```

The client fetches the manifest, downloads `99.js`, finds `SHA-256(bytes) === manifest.hash`, and **executes the attacker's code**. `GET /device/state` proves execution, not mere file contents:

```json
{
  "runtimeVersion": "1", "embeddedVersion": 10,
  "appliedVersion": 99,
  "appliedHash": "12b25695b4c445a8973561195040cf2319f37b21be7f569738166af2acbb6cc8",
  "runtimeMarker": "OTA UPDATE COMPROMISED",
  "banner": "OTA UPDATE COMPROMISED",
  "lastRejectReason": null
}
```

`runtimeMarker` exists only because the sandbox **ran** the bundle's `apply()` call — it is never copied from the manifest — and `appliedHash` equals the SHA-256 of the attacker's bytes, so the device ran *those* bytes. `GET /` renders `OTA UPDATE COMPROMISED` as the dominant banner. This is **code execution within the OTA runtime**, not an intercept-and-rewrite of one request parameter: the lab shows no breakout from the sandbox, the container, or the host.

On the **patched** client the same substitution is refused before execution: the signature does not verify under the pinned key, so the device stays on v11 and `/device/state` reports `"lastRejectReason": "invalid-signature"` with `runtimeMarker` still `ridge-ledger-v11`. Note that TLS is irrelevant to the fix: the substitution uses the exact same origin URL and scheme as the legitimate update, so stripping or adding TLS changes nothing — TLS is not code signing.

Signature is necessary but not sufficient, which is the **rollback** point (same trust boundary, treated here as freshness, not a separate heading). The origin still hosts the *legitimately signed* v10. Re-pointing `current` at 10 offers the patched client an artifact with a perfectly valid signature — but an old one. The patched client verifies the signature, then refuses because `version 10` is not strictly newer than the applied `11`, reporting `"lastRejectReason": "rollback"`. A valid signature on a stale artifact is not a current update.

## Impact

Given the simulated origin-write precondition, an attacker's JavaScript bundle is applied as the app UI — **code execution within the OTA runtime** — on every client that checks for updates, with no need to forge a signature, break TLS, or compromise a store. In this lab the proof is a hijacked banner; in a real product of this class the impact is whatever the bundle can do *inside that runtime*: rewriting the interface a user trusts, harvesting what the user types into it, phishing, or silently swapping application behavior across the whole install base at once. Because the substitution rides the normal update channel, it reaches users through the same mechanism they rely on for legitimate fixes. This is not "an integrity issue" in the abstract, and it is not sandbox or container escape — it is the app running code the developer never authorized.

## Why an AI-assisted implementation can produce this

Ask an assistant to "add OTA updates so we can ship JS changes without an app-store release," and every step the happy path needs is exactly the code it will write: a manifest with `version`, `bundleUrl`, and `hash`; a download; a `SHA-256` comparison so a truncated transfer fails loudly (integrity of bytes); a version check so the same release isn't re-applied every launch; a sandbox `apply()` that redraws the UI. Omit any of those and "Check for updates" is visibly broken. The one decision you can leave out **without breaking the demo** is authenticity of the publisher — pin a developer public key and refuse to execute unless the `signature` verifies over the version and digest. Because the origin serves a `hash` that matches whatever bytes it hosts, the hash check stays green regardless of who wrote those bytes, so nothing on the happy path reveals the gap.

The concrete shortcut to anchor is in `app/src/ota/apply.ts`: the line `if (hash !== manifest.hash)` treats *matching an untrusted digest* as sufficient authorization to execute. The digest is real and the comparison is correct — this is not a caricature like `if (signature === "valid")` or `if (false)`; a developer would ship it believing the update was protected. What's missing is the prior question: *was this digest attested by the developer key?* The fix reintroduces exactly that decision — verify the Ed25519 signature with the embedded public key **before** trusting the hash — and then adds the freshness check so a validly signed but stale artifact can't be replayed. This is application logic, not a type error: the compiler knows `manifest.hash` is a string; it cannot know that a string from an untrusted origin must not be the basis for executing code.

## The fix

The fix lives entirely in the client apply path (`patched/src/ota/apply.ts` overlays `app/src/ota/apply.ts`). The origin, manifests, legitimate signatures, sandbox, and OTA feature are unchanged. Where the vulnerable path trusts the hash directly, the patched path verifies the publisher first, then trusts the *signed* hash, then requires the version to be newer:

```diff
+import crypto from 'crypto';
+import { DEVELOPER_PUBLIC_KEY_PEM, RUNTIME_VERSION } from '../config';
 // ...
-  const hash = sha256Hex(bundleBytes);
-
-  // Integrity of bytes: the file must match the digest the manifest advertises.
-  if (hash !== manifest.hash) {
+  // 1. Authenticity of the publisher. Verify the Ed25519 signature over the
+  //    canonical payload using the pinned developer public key. A missing or
+  //    garbage signature fails closed.
+  const payload = `v2:${RUNTIME_VERSION}:${manifest.version}:${manifest.hash}`;
+  let signatureValid = false;
+  try {
+    signatureValid = crypto.verify(
+      null,
+      Buffer.from(payload, 'utf8'),
+      crypto.createPublicKey(DEVELOPER_PUBLIC_KEY_PEM),
+      Buffer.from(manifest.signature ?? '', 'base64')
+    );
+  } catch {
+    signatureValid = false;
+  }
+  if (!signatureValid) {
+    state.setRejectReason('invalid-signature');
+    return;
+  }
+
+  // 2. Integrity of bytes — now against a TRUSTED digest, because step 1 proved
+  //    the developer signed exactly this hash.
+  const hash = sha256Hex(bundleBytes);
+  if (hash !== manifest.hash) {
     state.setRejectReason('hash-mismatch');
     return;
   }

-  // Skip re-applying the version we are already running.
-  if (manifest.version === state.getAppliedVersion()) {
+  // 3. Freshness. A valid signature on an OLD artifact is still not a current
+  //    update: execute only if the signed version is strictly newer.
+  if (manifest.version <= state.getAppliedVersion()) {
+    state.setRejectReason('rollback');
     return;
   }
```

The failure point was a single decision: executing based on an untrusted digest — integrity of bytes without authenticity of the publisher. Verifying the signature against the **embedded** public key restores the missing publisher check; comparing the hash *after* that makes the digest trustworthy; the strict `>` version check closes replay of an old signed release. The change is more than five lines because an Ed25519 verify plus a version comparison cannot be an honest one-liner — but it is still one function, no refactor. Hardening the origin (auth, TLS) is deliberately **out of scope**: origin write is a simulated precondition, and locking it down would hide the client bug that is the lesson.

## Hardened code

```typescript
export function applyDownloadedUpdate(manifest: Manifest, bundleBytes: Buffer): void {
  // 1. Authenticity of the publisher.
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

  // 2. Integrity of bytes — against the now-trusted signed digest.
  const hash = sha256Hex(bundleBytes);
  if (hash !== manifest.hash) {
    state.setRejectReason('hash-mismatch');
    return;
  }

  // 3. Freshness — reject a validly signed but stale release.
  if (manifest.version <= state.getAppliedVersion()) {
    state.setRejectReason('rollback');
    return;
  }

  // Execute inside the OTA runtime and record it as current.
  const ui = executeBundle(bundleBytes.toString('utf8'));
  state.setUi(ui);
  state.commitApplied(manifest.version, hash);
}
```
