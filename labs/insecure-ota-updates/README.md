# insecure-ota-updates

**Vulnerability class:** Software and data integrity failure — OTA JavaScript updates accepted and executed without verifying a developer signature (A08:2021). A secondary learning point is rollback: even a validly signed update must be refused if it is not newer than what is already applied.

**Ridge Ledger** is a fictional trail-journal app that updates Over-The-Air: the running app can download a new JavaScript bundle and apply it **inside its OTA runtime** — executing it as the new UI, with no new app-store binary. This lab simulates a small **Expo-like** updates pipeline and a local update origin (it is **not** Expo, not an app store, and not a real CDN). The client ships with a factory bundle (v10) and, on launch, applies the hosted legitimate release (v11) — so the app already works before you attack it. The bug is in the **client's apply decision**: it trusts a SHA-256 hash that travels in the same manifest as the download, and never checks who published the code. Note that **write access to the update origin is a simulated precondition** in this lab (it stands in for an already-compromised delivery path) — it is **not** an additional vulnerability you are meant to find or fix.

## Responsible use

This lab is for **learning on systems you own or are explicitly authorized to test**. Run it only locally inside this repo's Docker stack. Do not point these techniques at any system without permission.

## Provenance

This is a didactic construction. Ridge Ledger is fictional; the pipeline is a teaching stand-in that reproduces the trust chain `manifest → bundle → verify → execute`. It does **not** reconstruct or evaluate any real vendor's OTA service, protocol, or CDN, and it makes no claim about the security of Expo or any other product. The origin compromise is **simulated** through a host-writable release directory, not a real intrusion and not a bug the lab teaches.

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

Work like you would against a real app — browser, `curl`, and reading the client's apply path in `app/` (the source is part of the lab). The origin at `:3001` is published so you can inspect it the way you'd inspect a CDN with tooling.

1. **The update origin.** The client checks `:3001` for updates. Fetch `GET http://localhost:3001/manifest`. What does the client learn from it, and where does the bundle live?
2. **The bundle.** Fetch the `bundleUrl` (e.g. `GET http://localhost:3001/bundles/11.js`). Is this data, or is it code? What happens to it when the client "applies" an update?
3. **The apply decision.** Read `app/src/ota/apply.ts`. Before the client **executes** a downloaded bundle, what exactly does it check? What does it *not* check? Where does the value it trusts come from?
4. **The manifest's own fields.** The manifest carries both a `hash` and a `signature`. Which one does the client act on? Who produced each, and from where?
5. **Hypothesis.** If the client executes a bundle whenever the bytes match a digest that arrives in the same manifest as the bundle, what would it take to make it execute *your* bundle? (The `origin/releases/` files are host-writable — that is the lab's **simulated delivery-path precondition**, standing in for an already-compromised update host. It is not the bug; the client's missing check is.)

Form the requests yourself. The automated script below mirrors the same discovery → substitution path for reproducible verification; it is not a substitute for walking the investigation once.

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

See [EXPLANATION.md](EXPLANATION.md) for the full architecture → attack → fix arc — including why the hash is untrusted, why TLS is not code signing, why the origin write is a simulated precondition, and how the fix separates integrity, authenticity, and freshness.
