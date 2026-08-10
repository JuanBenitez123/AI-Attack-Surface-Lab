# ARCHITECTURE.md

Fixed technical decisions that apply to every lab in this repo.
These are not up for reconsideration per lab. If a lab genuinely cannot be built with this stack, flag it before writing any code.

---

## Stack

| Layer | Choice | Rationale |
|-------|--------|-----------|
| Backend runtime | Node 22 LTS | |
| Language | TypeScript 5 | |
| HTTP framework | Express 4 | Most representative of AI-generated backends |
| Database | PostgreSQL 16 | Only when the lab needs persistent state |
| Frontend | React 18 + Vite | Default — omitted only when the exploit cannot be performed through a browser UI. Thin but realistic; the surface the learner interacts with and attacks with real tools (DevTools, Burp). See "Frontend convention". |
| Exploit scripts | Python 3.12 + `requests` (default) or `curl`/shell for network-layer labs | Varies per lab; documented in each SPEC.md |
| Containers | Docker + Docker Compose v2 | One Compose stack per lab, no shared services |
| Diagrams | Mermaid | Text in repo, renders on GitHub, no binary assets |

**Version pinning:** pin major versions in `package.json` and `Dockerfile`. Do not pin patch versions.

---

## Folder structure

Every lab lives under `labs/<lab-name>/` and is fully self-contained.

```
labs/<lab-name>/
├── README.md               # What the lab teaches, how to run it, responsible-use note
├── SPEC.md                 # What this lab must demonstrate + acceptance criteria
├── PLAN.md                 # Implementation plan derived from SPEC
├── docker-compose.yml      # Spins up the full vulnerable lab stack
├── docker-compose.patched.yml  # Overlay: mounts patched/ over app/ (fix stack)
├── app/                    # The vulnerable application
│   ├── src/
│   │   ├── index.ts        # Entry point
│   │   ├── routes/         # Route handlers
│   │   └── middleware/     # Auth and other middleware
│   ├── package.json
│   ├── tsconfig.json
│   └── Dockerfile
├── patched/                # ONLY the files the fix changes — the diff as a folder
│   └── src/…               # Mirrors app/src/ paths; one file per changed file
├── web/                    # The frontend — thin but realistic React + Vite SPA (:3002)
│   ├── src/
│   ├── index.html
│   ├── package.json
│   └── vite.config.ts
├── exploit/                # Proof of concept
│   ├── run.py              # Main exploit script (or run.sh for curl-based labs)
│   └── README.md           # What the exploit does, expected output
├── EXPLANATION.md          # Full arc: architecture → attack → impact → why AI → fix
└── diagram.mmd             # System architecture + attack flow in Mermaid
```

**Rules:**
- No file lives outside its lab directory except the repo-level `README.md`, `LICENSE`, and `claude/`.
- Adding a lab means adding a folder. Nothing else in the repo changes.
- The `app/` directory contains only the vulnerable application. The fix lives in `patched/` — see "The fix delivery convention" below.

---

## The fix delivery convention

The vulnerable app and its fix must differ by the smallest possible change, and that change must be both **readable** (a human can see the diff) and **executable** (the same exploit can be run against the fixed code). One mechanism satisfies both:

- **`patched/` holds only the files the fix changes** — not a copy of `app/`. If the fix touches one file, `patched/` contains one file, at the same path it has under `app/` (e.g. `app/src/routes/x.ts` → `patched/src/routes/x.ts`). The folder *is* the diff.
- **`docker-compose.patched.yml` overlays `patched/` onto `app/`** via bind mounts, then the stack runs the fixed code. It composes with the base file: `docker compose -f docker-compose.yml -f docker-compose.patched.yml up`.
- **`diff app/src/... patched/src/...` is exactly the diff shown in `EXPLANATION.md`.** Same artifact, two formats — one to read, one to run.
- **The exploit's `--patched` flag** points the same request sequence at the patched stack and inverts its assertion: it expects the failure response (the fix working) instead of the success response.

Why this and not the alternatives:
- An env var like `PATCHED=true` branching inside the handler puts the fix *inside* the vulnerable code — a spoiler, and not how the bug would really ship.
- A `.patch` file forces the reader to parse `diff -u` by hand to see the change.
- A full `app-patched/` copy duplicates the whole app and hides the one line that matters.

**Runtime requirement this imposes:** the container must run TypeScript from `src/` (via `tsx` or equivalent), not a precompiled `dist/`. Otherwise the process reads stale compiled JS and the `patched/` overlay has no effect without a rebuild. Labs run from source in development mode; this is what makes the overlay convention work.

---

## Docker conventions

Each lab's `docker-compose.yml` defines a self-contained stack.

```yaml
# Naming convention: <lab-name>-app, <lab-name>-db, etc.
services:
  app:
    build: ./app
    ports:
      - "3000:3000"
    environment:
      NODE_ENV: development
    depends_on:
      - db          # only if the lab uses a database

  db:               # only when the lab needs persistent state
    image: postgres:16
    environment:
      POSTGRES_DB: lab
      POSTGRES_USER: lab
      POSTGRES_PASSWORD: lab
    ports:
      - "5432:5432"
```

**Port conventions:**
- Public application entry point (single app, or the gateway in a split stack): `3000`
- Frontend (Vite dev server, mapped from Vite's default to a fixed lab port): `3002`
- Database: `5432`
- Additional services (internal API behind a gateway, mock CDN, mock update server): `3001`, `3003`, `3004`, …

Ports are assigned **by role**, not by a fixed "the app is always 3000" rule — in a split stack `3000` is the gateway and the real data service may be `3001`. No lab uses ports below 3000 or above 3999. Every port a lab needs is published to the host so the learner's tools (browser, DevTools, Burp, `curl`) reach it without any special configuration.

---

## Frontend convention

A web frontend is the default for every lab, because the repo's premise is that people learn by *interacting* — a lab you can only read an exploit script against teaches less than one you can operate, inspect, and attack with the tools of the craft. The frontend is thin but never fake.

**When it is omitted.** The default is dropped only when the exploit genuinely cannot be performed through a browser UI — forcing a web SPA there would be decorative and would break the "never invent a synthetic request" rule below. Known cases in the catalog:

- `host-header-proxy-bypass` — the exploit is a `curl` with a forged `Host` header; a browser cannot forge that header. Client surface: `curl`.
- `insecure-ota-updates` — the client is a React Native app, not a SPA; a web page at `:3002` has nothing to say about the OTA mechanism. Client surface: the RN app + mock update server.
- `security-misconfig` — a server-configuration problem demonstrated with `curl` and directory-enumeration tooling, not a UI.

Each such lab states its client surface in its `SPEC.md`. Every other lab ships the web frontend.

- **Thin but realistic.** Minimal React + Vite SPA in `web/`, served at `:3002`. Only the screens the lab needs (typically: log in, view the thing the bug exposes). No router library, state manager, or styling framework unless the lab genuinely needs it. It is the surface, not the deliverable — but it must look and behave like an app a developer would actually ship, or the lab reads as a toy.
- **Interceptable by real tools.** The SPA makes ordinary HTTP requests that are fully visible in browser DevTools and interceptable in Burp Suite with no special setup — every port is published to the host. The learner attacks the running system with DevTools / Burp / `curl`, exactly as they would a real target. The frontend does not contain a custom "attack console" or lab-only shortcut endpoints; inventing a synthetic request the browser would never really make breaks the realism the moment someone opens Burp.
- **Talks only to the lab's public surface.** In a split stack the SPA calls the gateway, never the internal service. If the frontend called the "internal" service directly, an inspector would see the fiction collapse.
- **Token storage default:** bearer token in `localStorage` (what an assistant-generated SPA does by default, and what lets DevTools/Burp read it) — *unless the lab is specifically about session/cookie design* (e.g. `session-design-csrf`), where the storage choice is itself the subject and is specified in that lab's SPEC.
- **`exploit/run.py` is still the canonical verification.** The frontend demonstrates the bug interactively; the exploit script proves it reproducibly and is what satisfies Definition-of-Done items 2 and 3. The UI never replaces it.

The frontend runs from source via the Vite dev server (consistent with the source-from-`src/` requirement in "The fix delivery convention"), so no production build step is needed to run a lab.

---

## Backend conventions

**Entry point:** `app/src/index.ts` starts the Express server.

**Route structure:** one file per logical resource under `app/src/routes/`. Keep route handlers small — business logic lives in a service layer under `app/src/services/` if it has more than ten lines.

**Auth pattern (for labs that involve authentication):** JWT in the `Authorization: Bearer <token>` header. The middleware lives in `app/src/middleware/auth.ts` and attaches the decoded payload to `req.user`. This is the realistic pattern — and it is exactly where authorization bugs hide.

**Database access:** raw SQL with parameterized queries via `pg` (node-postgres). No ORM. This keeps the data layer visible and makes the fix for any data-access vulnerability immediately readable.

**Error responses:** always `{ "error": "message" }`. Never leak stack traces, query details, or internal identifiers in error responses — unless the lab is specifically about information exposure, in which case the leak is intentional and documented in the SPEC.

**Seed data:** each lab that needs database state includes an `init.sql` mounted into the Postgres container. The seed creates realistic-looking but entirely fictional users, products, or entities — never anything that resembles real data.

---

## Exploit script conventions

**Python labs (`exploit/run.py`):**

```python
#!/usr/bin/env python3
"""
Lab: <lab-name>
Demonstrates: <one sentence>

Expected output when vulnerable:
  <exact response that proves exploitation>

Expected output when patched:
  <exact response that proves the fix works>
"""

import requests

BASE_URL = "http://localhost:3000"

def exploit():
    # Step-by-step, commented
    pass

if __name__ == "__main__":
    exploit()
```

The exploit script is documentation as much as code. Every step is commented. A reader who has never seen the lab should understand what is happening and why it works.

**Shell labs (`exploit/run.sh`):** same principle. Each `curl` call is preceded by a comment explaining what it sends and what to look for in the response.

**`--patched` flag:** every exploit script accepts a `--patched` flag that runs the same request sequence against the patched stack (brought up with `docker-compose.patched.yml`, per "The fix delivery convention" above) and asserts the failure response instead of the success one. This is how the fix is verified — same exploit, inverted expectation.

---

## TypeScript configuration

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "CommonJS",
    "strict": true,
    "esModuleInterop": true,
    "outDir": "./dist",
    "rootDir": "./src"
  }
}
```

`strict: true` is non-negotiable. The vulnerable code must be type-safe — the bug is a logic error, not a type error.

---

## What varies per lab

Everything above is fixed. These vary and are specified in each lab's `SPEC.md`:

- Whether the lab needs a database.
- Whether the default web frontend applies, or the client surface is different (mobile, CLI) — documented in the lab's SPEC.
- Whether the exploit is Python or shell.
- Secondary services (mock CDN, mock update server, mock proxy target).
- Seed data shape and volume.
- Specific packages beyond the base stack (e.g., `jsonwebtoken`, `bcrypt`, `node-forge`).

If a lab needs a package not listed here, it goes in the lab's own `package.json` and is documented in the SPEC. It does not get added to a shared dependency list.