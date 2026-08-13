# idor-header-auth

**Vulnerability class:** Object-level authorization failure (BOLA / IDOR) — API1:2023 / A01:2021.

A training-log service authenticates callers with a JWT, then on its internal API decides *whose* private logs to return from a request-controlled `Uid` header. Authentication passes; authorization does not. Opaque UUIDs alone do not close the hole if the app also exposes other users' identifiers through a normal feature (here: a weekly leaderboard).

## Responsible use

This lab is for **learning on systems you own or are explicitly authorized to test**. Run it only locally inside this repo's Docker stack. Do not point these techniques at any system without permission.

## Prerequisites

- **Docker Desktop** installed **and running**. Start Docker Desktop first and wait until it shows **"Engine running"** before you run any `docker compose` command. If the engine is off you'll get an error like `failed to connect to the docker API ... check if the daemon is running`.
- **Python 3** with `pip` (only for the automated verification step).
- Free local ports: `3000`, `3001`, `3002`, `5432`.

## Quick start (vulnerable stack)

```bash
cd labs/idor-header-auth
docker compose down -v
docker compose up -d --build
```

Open **http://localhost:3002** and sign in:

| Email | Password |
|-------|----------|
| `jordan.cyclist@training.invalid` | `training123` |

You should see **your own** training logs. A second account exists in the seed for realism, but you do not need its credentials for the exercise — and you should not need anyone to hand you another athlete's id.

## Investigate (don't skip this)

Work like you would against a real app. Use DevTools and/or Burp — not a lab-only "attack" screen (there isn't one).

1. **Session.** After login, find the bearer token (Application → Local Storage, or the `Authorization` header on any `/api/*` call).
2. **JWT.** Decode the token (jwt.io or a base64 decode of the middle segment). Note which claim names *you*. Confirm that editing that claim and replaying the token fails authentication — the signature matters.
3. **A normal data request.** Inspect `GET /api/training-logs` to the gateway (`:3000`). Ask: where does the server learn whose logs to return? Compare what you see in the JWT with what identity-related headers appear on the wire.
4. **Product surface.** Open **Leaderboard** in the UI (or watch `GET /api/leaderboard`). Rankings are public/aggregated — but notice what identifiers the response includes for other athletes.
5. **Hypothesis.** If the internal service trusts a client-visible identity header separately from the verified token, what happens if you reach that service **directly** (`:3001` is published for tooling) while keeping your own JWT and changing only that header?

Form the request yourself in Burp Repeater or `curl`. The automated script below mirrors the same discovery → direct-call path for verification; it is not a substitute for walking the investigation once.

When it works, the private notes of another athlete appear under your valid session — including personal detail that never shows up in your own "My logs" view.

## Automated verification

```bash
pip install requests
python exploit/run.py
```

Expected: a line starting with `[VULNERABLE] leaked user_id=` followed by the UUID discovered from the leaderboard.

## Patched stack

```bash
docker compose down
docker compose -f docker-compose.yml -f docker-compose.patched.yml up -d --build
python exploit/run.py --patched
```

Expected: a line starting with `[PATCHED] exploit failed: got own user_id=`.

The same direct request to `:3001` now returns only your own logs.

## Services

| Port | Service |
|------|---------|
| 3002 | Web UI (React + Vite) |
| 3000 | Gateway (login + API proxy) |
| 3001 | Internal API (direct attack surface for tooling) |
| 5432 | PostgreSQL |

## Learn more

See [EXPLANATION.md](EXPLANATION.md) for the full architecture → attack → fix arc (including why the JWT is not forged, how the UUID is discovered, and why the happy path hides the bug).
