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
| Frontend | React 18 + Vite | Only when the lab needs a UI; kept minimal |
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
- Main application: `3000`
- Database: `5432`
- Any mock secondary service (e.g., a fake CDN, a mock update server): `3001`, `3002`, etc.

No lab uses ports below 3000 or above 3999.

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
- Whether the lab needs a frontend.
- Whether the exploit is Python or shell.
- Secondary services (mock CDN, mock update server, mock proxy target).
- Seed data shape and volume.
- Specific packages beyond the base stack (e.g., `jsonwebtoken`, `bcrypt`, `node-forge`).

If a lab needs a package not listed here, it goes in the lab's own `package.json` and is documented in the SPEC. It does not get added to a shared dependency list.