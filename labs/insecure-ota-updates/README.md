# insecure-ota-updates

**Vulnerability class:** Software and data integrity failure — OTA JavaScript updates accepted and executed without verifying a developer signature (A08:2021). A secondary learning point is rollback: even a validly signed update must be refused if it is not newer than what is already applied.

**Ridge Ledger** is a fictional trail-journal app that updates Over-The-Air: the running app can download a new JavaScript bundle and apply it **inside its OTA runtime** — executing it as the new UI, with no new app-store binary. This lab simulates a small **Expo-like** updates pipeline and a local update origin (it is **not** Expo, not an app store, and not a real CDN). The client ships with a factory bundle (v10) and, on launch, applies the hosted legitimate release (v11) — so the app already works before you attack it. The bug is in the **client's apply decision**: it trusts a SHA-256 hash that travels in the same manifest as the download, and never checks who published the code. Note that **write access to the update origin is a simulated precondition** in this lab (misconfigured staging publish routes on `:3001` — standing in for stolen deploy credentials) — it is **not** an additional vulnerability you are meant to find or fix.

## Responsible use

This lab is for **learning on systems you own or are explicitly authorized to test**. Run it only locally inside this repo's Docker stack. Do not point these techniques at any system without permission.

## Provenance

This is a didactic construction. Ridge Ledger is fictional; the pipeline is a teaching stand-in that reproduces the trust chain `manifest → bundle → verify → execute`. It does **not** reconstruct or evaluate any real vendor's OTA service, protocol, or CDN, and it makes no claim about the security of Expo or any other product. The origin compromise is **simulated** through unauthenticated staging HTTP routes on the update origin (`POST /publish`, `PUT /bundles/...`), not a real intrusion and not a bug the lab teaches.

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

Open **http://localhost:3000**. You should see the Ridge Ledger device screen with the banner **Trail weather: fair** and a short trail journal — the legitimate v11 OTA update, already applied. "Check for updates" is a normal product control. There is no login.

## Investigate (don't skip this)

Work like you would against a closed-source app — browser, `curl`, probing unknown ports and paths. You do **not** need the repo to find the bug; treat `app/` as confirmation after the fact. The origin at `:3001` is published so you can reach it from the host the way you'd reach a CDN after recon.

1. **The device only.** Open `:3000`. The UI already shows an OTA update (`update 11`). Click **Check for updates** with DevTools → Network open. What request does the *browser* send? Does it talk to `:3001` at all?
2. **Find another service.** Updates had to come from somewhere. Probe ports near `:3000` (or scan the host). When you find a second HTTP listener, enumerate paths — `/manifest`, `/releases`, common guesses — until JSON appears.
3. **Read the manifest.** What fields does it carry? Follow `bundleUrl`. Is the response data or executable code?
4. **Black-box the client's checks.** If you can publish to the update host (the lab's simulated precondition — staging routes on `:3001` you discover by probing), tamper the bundle without changing the manifest, trigger an update, and read `lastRejectReason`. Then try `POST /publish` with a matching hash and a nonsense `signature`. What did the client enforce?
5. **Hypothesis.** Which property is missing — integrity of bytes, authenticity of the publisher, or both? Staging write access is the precondition, not the lesson.

Form the experiment yourself. The automated script mirrors the substitution for verification; it is not a substitute for the recon once.

## Automated verification

```bash
pip install requests
python exploit/run.py
```

Expected: a line starting with `[VULNERABLE] modified OTA bundle accepted`. The device screen at `http://localhost:3000` now shows **OTA UPDATE COMPROMISED**, and `GET http://localhost:3000/device/state` reports `runtimeMarker: "OTA UPDATE COMPROMISED"` — proof the OTA runtime **executed** the substituted bundle.

## Patched stack

```bash
docker compose down
docker compose -f docker-compose.yml -f docker-compose.patched.yml up -d --build
python exploit/run.py --patched
```

Expected: a line starting with `[PATCHED] modified OTA bundle rejected`. The device stays on **Trail weather: fair**; the substituted bundle is refused because its signature does not verify under the pinned developer key. Legitimate OTA still works — v11 is applied on startup exactly as before.

Advanced check (patched stack only):

```bash
python exploit/run.py --rollback
```

Expected: `[PATCHED] signed rollback rejected` — a *legitimately signed but older* release (v10) is refused because it is not newer than what is applied.

## Services

| Port | Service |
|------|---------|
| 3000 | OTA client / device screen (the app you open and attack) |
| 3001 | Update origin (hosts manifests + bundles; stands in for a CDN) |

## Learn more

See [EXPLANATION.md](EXPLANATION.md) for the full architecture → attack → fix arc. **The attack** is written from an attacker's seat: no source code, no Compose file — only what you learn from the device UI, DevTools, port probing, enumerating `:3001`, black-box experiments over HTTP, and (given staging access) publishing a malicious bundle.
