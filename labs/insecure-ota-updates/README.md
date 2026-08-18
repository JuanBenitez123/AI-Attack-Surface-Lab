# insecure-ota-updates

**Vulnerability class:** Software and data integrity failure (A08:2021). An OTA JavaScript client executes a downloaded bundle after checking a hash carried in the same manifest, without verifying a developer signature. A secondary point, demonstrated separately on the patched stack, is freshness: a validly signed update must still be refused if it is not newer than what is already applied.

This lab is about a distinction, not a difficult exploit. **Integrity ≠ authenticity:** a matching hash proves the bytes were not corrupted. It does not prove the developer authorized them. The attack path is short on purpose. The lesson is the client's apply decision.

**Ridge Ledger** is a fictional trail-journal app that updates Over-The-Air: it downloads a JavaScript bundle and applies it **inside its OTA runtime** (no new app-store binary). The pipeline is **Expo-like** and local. It is not Expo, not an app store, and not a real CDN. The client ships with factory v10 and, on launch, applies hosted v11, so the app already works before you investigate.

**Precondition vs finding.** Being able to serve bytes on the update channel (compromised bucket, stolen deploy credentials, malicious mirror, MitM) is the standard threat model for update code signing. The lab **assumes that position** via staging HTTP routes on `:3001`. That access is scaffolding, not a second bug and not what the fix changes. TLS authenticates the server you reached, not the author of the bundle; HTTPS would not close an authorship hole.

## Responsible use

This lab is for **learning on systems you own or are explicitly authorized to test**. Run it only locally inside this repo's Docker stack. Do not point these techniques at any system without permission.

## Provenance

This is a didactic construction. Ridge Ledger is fictional. The stack reproduces the trust chain `manifest → bundle → verify → execute`. It does **not** reconstruct or evaluate any real vendor's OTA service, protocol, or CDN, and it makes no claim about Expo or any other product.

## Prerequisites

- **Docker Desktop** installed **and running**. Start it and wait for **"Engine running"** before any `docker compose` command.
- **Python 3** with `pip` (only for the automated verification step).
- Free local ports: `3000` and `3001`.

## Quick start (vulnerable stack)

```bash
cd labs/insecure-ota-updates
docker compose down -v
docker compose up -d --build
```

Open **http://localhost:3000**. You should see Ridge Ledger with the banner **Trail weather: fair** and a short trail journal: legitimate v11, already applied. "Check for updates" is a normal product control. There is no login.

## Investigate

Work from the device UI, DevTools, and `curl`. Form a hypothesis before reading [EXPLANATION.md](EXPLANATION.md). On Windows PowerShell, use `curl.exe`.

1. **The device.** Open `:3000`. Click **Check for updates** with DevTools → Network. What does the *browser* send? Does it talk to another host at all?
2. **The origin.** Updates had to come from somewhere. Probe ports near `:3000`. When a second HTTP listener answers, enumerate paths until you get a manifest.
3. **The manifest.** What fields does it carry (`hash`, `signature`, `bundleUrl`, `version`)? Follow the bundle URL. Is the body data, or executable code?
4. **What does the client check?** The lab lets you change what the origin serves (the delivery-path precondition above). Use that to test: if the bytes no longer match the advertised digest, what happens? If a new release carries a digest that matches *its* bytes but a signature you did not forge under a developer key, what happens? Read `lastRejectReason` and the device screen.
5. **Hypothesis.** Which property is missing: integrity of bytes, authenticity of the publisher, or both? Serving bytes on the origin is the given. The question is what the client treats as authorization to execute.

## Automated verification

```bash
pip install requests
python exploit/run.py
```

Expected: a line starting with `[VULNERABLE] modified OTA bundle accepted`. The device at `http://localhost:3000` shows **OTA UPDATE COMPROMISED**, and `GET http://localhost:3000/device/state` reports `runtimeMarker: "OTA UPDATE COMPROMISED"`: the OTA runtime **executed** the substituted bundle.

## Patched stack

```bash
docker compose down
docker compose -f docker-compose.yml -f docker-compose.patched.yml up -d --build
python exploit/run.py --patched
```

Expected: `[PATCHED] modified OTA bundle rejected`. The device stays on **Trail weather: fair**; the substituted bundle is refused because the signature does not verify under the pinned developer key. Legitimate OTA still works: v11 applies on startup as before.

Secondary check (patched stack only; freshness, not the primary finding):

```bash
python exploit/run.py --rollback
```

Expected: `[PATCHED] signed rollback rejected`. A legitimately signed but older release (v10) is refused because it is not newer than what is applied.

## Services

| Port | Service |
|------|---------|
| 3000 | OTA client / device screen |
| 3001 | Update origin (manifests and bundles) |

## Learn more

See [EXPLANATION.md](EXPLANATION.md) for architecture, the attack walkthrough, impact, and the fix.
