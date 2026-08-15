# EXPLANATION — insecure-ota-updates

## Architecture overview

**Ridge Ledger** is a fictional trail-journal app delivered as an Over-The-Air (OTA) JavaScript pipeline. The "app binary" is a small Node/TypeScript OTA client at `:3000` that renders a phone-like device screen from the **currently applied** JS bundle. On launch it applies a factory bundle (version `10`) that ships inside the client, then checks a local **update origin** at `:3001` for a newer bundle and applies it. A bundle is not data — it is real JavaScript, and "applying" it means **executing** it inside the OTA runtime: a restricted `vm` sandbox whose only capability is an `apply()` function that redraws the screen (banner, journal entries, a runtime marker). This is an **Expo-like didactic pipeline** (`manifest → bundle → verify → execute`); it is not Expo, React Native, a store, or a real CDN, and it says nothing about any real vendor's OTA security.

The update origin publishes a `manifest` and the bundle bytes. The manifest carries `version`, an origin-relative `bundleUrl`, a `hash` (SHA-256 of the bundle bytes), an Ed25519 `signature`, and `createdAt`. The legitimate v11 release is served already signed; the historical v10 artifact stays hosted too. After `docker compose up`, opening `http://localhost:3000` already shows the v11 banner **Trail weather: fair** — OTA has already happened, so you can watch the mechanism work before attacking it.

The **trust boundary is the client**. The origin is untrusted infrastructure: even if it spoke TLS, TLS authenticates *the server you connected to*, not *the developer who wrote the bundle*. Only one principal is authorized to publish code — the holder of the developer **private key** — and the only place that fact can be checked is the client, using the developer **public key** pinned inside it (`app/src/config.ts`). That private key lives only on the author's machine and is never part of this lab. One more thing this lab **simulates rather than teaches**: the origin's hosted files are writable from the host (a compose bind-mount). That stands in for an *already-compromised delivery path* (a stolen origin credential, a malicious mirror). It is a **precondition**, not a second vulnerability, and it is **not** what the fix changes.

Three properties stay distinct throughout — do not collapse them: **hash = integrity of bytes** (the file matches a digest), **signature = authenticity of the publisher** (the developer key attested that digest and version), **monotonic version = freshness** (it is newer than what we already trust). See `diagram.mmd`.

## The attack

Integrity answers *are these the bytes the digest names?* Authenticity answers *did the developer authorize these bytes?* The vulnerable client does the first and skips the second.

What follows is the attack from an **attacker's point of view**. You do **not** have this repository, `docker-compose.yml`, or `app/src/*.ts`. You only have what you can observe on the network and on services you can reach — the same tools you'd use against a real OTA client you don't control: a browser, `curl`, port probing, reading JSON responses, and (once you have it) write access to the update host. Commands assume the vulnerable stack is running and you can reach `localhost`. On Windows PowerShell, if `curl` is an alias for `Invoke-WebRequest`, use `curl.exe`.

After the exploit works, reading the lab source confirms the mechanism; that confirmation step is at the end, not at the start.

### Phase 1 — What you can see without any server map

Open **http://localhost:3000**. You get a phone-like Ridge Ledger screen: banner **Trail weather: fair**, a trail journal, a **Check for updates** button, footer **Ridge Ledger · update 11**. You never installed anything from this page except HTML. The UI already changed since "install" — something pulled an update from elsewhere.

Open DevTools → **Network**, click **Check for updates**. You see exactly one interesting request from the browser:

```http
POST /device/check-update HTTP/1.1
Host: localhost:3000
```

The response is JSON — the device's view of itself:

```json
{
  "runtimeVersion": "1",
  "embeddedVersion": 10,
  "appliedVersion": 11,
  "appliedHash": "6c81dacd4604e88d85352dbf2e343391d3b710d10241ac1bc7eb9f58ec4db9e1",
  "runtimeMarker": "ridge-ledger-v11",
  "banner": "Trail weather: fair",
  "lastRejectReason": null
}
```

`embeddedVersion: 10` vs `appliedVersion: 11` tells you the client shipped with one release and **applied a newer one over the air**. `appliedHash` means it verified downloaded **bytes** against a digest — not just parsed JSON. That update did **not** go through the browser: there is no request to `:3001` (or any other host) in the Network tab. The device server fetches updates itself. So your recon must find that backend, not assume it lives on `:3000`.

View page source on the device screen and you also learn `POST /device/check-update` without reading any route file — it is inline in the HTML. `GET /device/state` is not linked in the UI, but it is a natural probe once you know the `/device/` prefix from the POST:

```bash
curl.exe http://localhost:3000/device/state
```

Same JSON as after **Check for updates**, without triggering a new fetch.

### Phase 2 — Find the update origin (no source code)

You know updates exist; you don't know the host or port. Real attackers get this from mobile traffic capture, reverse-engineering the app binary, DNS names in a config, or scanning the network around the app.

On this lab host, the origin is published next to the device. Probe the ports around the app:

```bash
curl.exe -s -o NUL -w "%{http_code}" http://localhost:3000/
curl.exe -s -o NUL -w "%{http_code}" http://localhost:3001/
```

`:3000` returns `200` (the phone). `:3001` returns something other than connection refused — another HTTP service. That is your update origin candidate. (A port scanner would show the same pair; you are not reading Compose files to learn it.)

Nothing on `:3001`'s root tells you the API. **Enumerate** — the same way you'd probe an unknown CDN:

```bash
curl.exe -i http://localhost:3001/manifest
curl.exe -i http://localhost:3001/releases
curl.exe -i http://localhost:3001/updates
```

`/manifest` returns `200` and JSON. `/releases` returns a version list. `/updates` (and other guesses) `404`. You discovered the origin's surface by **probing**, not by reading `origin/src/index.ts`.

```bash
curl.exe http://localhost:3001/manifest
```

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

The manifest names a **bundle URL**, a **hash**, and a **signature**. Follow the pointer the server gave you — no need to guess `/bundles/`:

```bash
curl.exe http://localhost:3001/bundles/11.js
```

That body is JavaScript, not configuration — a call to `apply({ banner: 'Trail weather: fair', runtimeMarker: 'ridge-ledger-v11', ... })`. The banner on the phone matches the bundle. **Applying an OTA update means executing this file inside the client's runtime**, not displaying it as text.

`GET /releases` lists other hosted versions (including v10). You will use that later for rollback; you found it by enumeration, not because a README told you.

Try to publish through HTTP — you should not find a write API:

```bash
curl.exe -X PUT http://localhost:3001/manifest
curl.exe -X POST http://localhost:3001/publish
```

Both fail (`404` or method not allowed). The origin is **GET-only**. That matters: the vulnerability is not "anyone can POST a malicious update." The client bug is separate from origin authentication.

### Phase 3 — Black-box: what does the client actually check?

You still do not know whether the client verifies the **signature**, the **hash**, both, or neither. Infer it by **changing the origin and watching the device** — the same method you'd use on a closed-source app once you can touch the delivery path.

**Simulated precondition (not a second bug):** in this lab, write access to the update host is standing in for work you already did elsewhere — shell on the updates server, stolen object-storage credentials, a compromised CI publish step. The lab represents that by letting you edit files on disk; a real attacker would explore the compromised server's filesystem (`find`, `ls` under `/var`, `/app`, the bucket console) until they locate manifests and bundles. They would **not** read `docker-compose.yml`. Here, the writable tree is under `origin/releases/` on the machine running Docker; on the compromised server you'd discover an equivalent layout by exploration, often hinted by paths in the manifest (`/bundles/11.js` → look for a `bundles/` directory).

First experiment — **tamper the bundle, leave the manifest alone**. Change one character in the hosted `bundles/11.js` (or replace it with garbage). Trigger an update:

```bash
curl.exe -X POST http://localhost:3000/device/check-update
```

The phone stays on **Trail weather: fair**. The JSON reports `"lastRejectReason": "hash-mismatch"`. **Conclusion:** the client recomputes SHA-256 over downloaded bytes and compares them to `manifest.hash`. **Hash = integrity of bytes.**

Second experiment — **restore the legitimate bundle**, then publish a **new** release with a matching hash but a **garbage signature**. Create attacker JavaScript (version 99 so you don't fight the "already on 11" skip):

`bundles/99.js`:

```javascript
apply({
  version: 99,
  banner: 'OTA UPDATE COMPROMISED',
  runtimeMarker: 'OTA UPDATE COMPROMISED',
  entries: [
    { trail: 'attacker-controlled', note: 'Shipped through OTA without a developer signature.' }
  ]
});
```

Compute the digest of **exactly those bytes** (newlines included):

```bash
python -c "import hashlib,pathlib; p=pathlib.Path('origin/releases/bundles/99.js'); print(hashlib.sha256(p.read_bytes()).hexdigest())"
```

Build `manifests/99.json` with that `hash`, `version: 99`, `bundleUrl: "/bundles/99.js"`, and a **random base64 string** for `signature` (you do not have the developer private key — and you should not need it):

```bash
python -c "import os,base64; print(base64.b64encode(os.urandom(64)).decode())"
```

Point the origin at this release. On a compromised host you'd discover how "current" is chosen by reading the filesystem; in this lab, `origin/releases/current` is a one-line pointer (`11` → change to `99`). Alternatively, an attacker could **overwrite** `manifests/11.json` and `bundles/11.js` in place and keep `current` at `11` — same class of attack, less obvious version number.

Confirm the origin now advertises your release (hosting only — the device has not run it yet):

```bash
curl.exe http://localhost:3001/manifest
curl.exe http://localhost:3001/bundles/99.js
```

Trigger one update cycle — button or:

```bash
curl.exe -X POST http://localhost:3000/device/check-update
```

On the **vulnerable** client the integrity check passes (hash matches **your** bytes) and the **signature is never validated**. The OTA runtime **executes** your JavaScript.

Proof is on the **device**, not on the origin disk:

- Reload **http://localhost:3000** — banner **OTA UPDATE COMPROMISED** (large, red).
- `curl.exe http://localhost:3000/device/state`:

```json
{
  "runtimeVersion": "1",
  "embeddedVersion": 10,
  "appliedVersion": 99,
  "appliedHash": "<sha256 of YOUR 99.js>",
  "runtimeMarker": "OTA UPDATE COMPROMISED",
  "banner": "OTA UPDATE COMPROMISED",
  "lastRejectReason": null
}
```

`runtimeMarker` is not copied from the manifest; it exists only because the sandbox **ran** your `apply()`. **Conclusion:** matching an **untrusted** hash is treated as enough to execute. **Signature = authenticity of the publisher** — and the vulnerable client never enforced it. You did not break TLS, forge Ed25519, or touch an app store.

This is **code execution within the OTA runtime**, not intercept-and-rewrite of one HTTP parameter, and not escape from the sandbox or the host.

`exploit/run.py` automates this black-box path for verification; it is not a different attack.

### Phase 4 — Same attack, patched client

Repeat Phase 3 on the patched stack (same origin files, same garbage signature, same POST). The device stays on v11; `"lastRejectReason": "invalid-signature"`. **Authenticity** is enforced before the hash is trusted. TLS still changes nothing — you used the same `http://localhost:3001` URL as the legitimate update.

### Phase 5 — Rollback (freshness, still from the attacker's seat)

You already enumerated `/releases` and saw v10 still hosted. On the patched stack, with the device on v11, re-point the origin at the **legitimate signed v10** (change `current` to `10`; do not alter `10.json` / `10.js`). `POST /device/check-update` again.

Signature verifies. Hash matches. The client still refuses: `"lastRejectReason": "rollback"`. **Monotonic version = freshness** — a valid signature on an old artifact is not a current update. (`python exploit/run.py --rollback` runs this sequence.)

### What the source code adds (after the fact)

If you open this repo **after** the black-box exploit, the behavior you inferred maps cleanly: `app/src/ota/check.ts` shows the client calls `GET /manifest` then `GET bundleUrl`; `app/src/ota/apply.ts` shows hash equality authorizing execute while `signature` is ignored; `patched/src/ota/apply.ts` adds verify-then-hash-then-`version > applied`. The walkthrough above is the path an attacker walks **without** that map — discovery, hypothesis, experiment, proof on the device.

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
