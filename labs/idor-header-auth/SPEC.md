# SPEC — `idor-header-auth`

> Object-level authorization (BOLA). API1:2023 / A01:2021. First lab of the repo — it sets the conventions the rest inherit.

---

## 1. What this lab teaches

A backend that determines *whose* data to return from a request-controlled header (`Uid`) instead of from the authenticated identity in the token it already validated. Authentication and authorization are two separate decisions: the token check proves *who is calling*; the ownership decision proves *whose object they may read*. This lab collapses the second into the first — the handler validates the caller's JWT and then queries by a `Uid` header that any caller can set. The lesson: an identifier that arrives in the request is never an identity. The identity is the one the server derived when it verified the token; everything else is input.

---

## 2. The vulnerable system

### What the application does

A minimal training-log service. A user logs in and reads their own training history (date, activity, duration, and a free-text `notes` field that carries personal detail). The system is split into two services, which is the reason the vulnerable header exists:

- **Gateway** (`:3000`) — the public entry point. It authenticates: verifies credentials at login, issues a JWT, and on every `/api/*` call verifies the bearer token, derives the caller's `uid` from it, and reinjects that `uid` as a `Uid` header when it forwards the request to the internal API. It also forwards the original `Authorization` header.
- **Internal API** (`:3001`) — believes it sits behind the gateway. It serves the data. It has its own `app/src/middleware/auth.ts` that verifies the bearer token and attaches the decoded payload to `req.user` (the developer left authentication in, because without it nothing works). But the handler reads the caller's identity for the query from the `Uid` header — "the gateway already put the right value there" — never from the `req.user` its own middleware just populated.

In the happy path the two values are always identical: the gateway derives `Uid` from the same token the API verifies, so the API's shortcut is invisible. It only diverges when a caller reaches the API with a `Uid` that does not match their token — which the API never checks.

### Endpoints

| Method | Service | Path | Auth | Request | Response (200) |
|--------|---------|------|------|---------|----------------|
| POST | Gateway `:3000` | `/auth/login` | none | `{ "email": string, "password": string }` | `{ "token": string }` |
| GET | Gateway `:3000` | `/api/training-logs` | Bearer | — (gateway injects `Uid` from token) | `{ "user_id": number, "logs": TrainingLog[] }` |
| GET | Internal API `:3001` | `/api/training-logs` | Bearer + `Uid` header | `Uid: <number>` | `{ "user_id": number, "logs": TrainingLog[] }` |

`TrainingLog = { id, date, activity, duration_min, notes }`.

The internal API is published to the host (`:3001`) in `docker-compose.yml`. That it is *reachable* is the lab's setup, not the lab's bug — the bug is what the API trusts once reached. Locking the API to an internal network is legitimate defense in depth and is named as such in `EXPLANATION.md`, but it is **not** the fix. This keeps the lab focused on object-level authorization and off the topic of the `host-header-proxy-bypass` lab.

### Data model

- `users` — `id` (PK), `email` (unique), `password_hash` (bcrypt), `display_name`.
- `training_logs` — `id` (PK), `user_id` (FK → users.id), `date`, `activity`, `duration_min`, `notes`.

Seed: two fictional users, ids **1001** and **1002**, and training logs for each with clearly distinguishable `notes`. User 1001's logs carry a personal-detail marker used as the proof string (see §3). All data is fictional; emails use the RFC-reserved `.invalid` TLD.

### The exact mechanism of the vulnerability

In the internal API handler for `GET /api/training-logs`:

1. `middleware/auth.ts` verifies the JWT from `Authorization` and attaches the decoded payload to `req.user` — this passes for any authenticated user and is required for the request to work at all.
2. The handler reads `req.headers['uid']` and queries `SELECT ... FROM training_logs WHERE user_id = $1` with that value — it never reads `req.user.uid`.

Step 1 authenticates the caller. Step 2 uses a caller-controlled value as the identity for the lookup. The verified `req.user.uid` and the `Uid` header are never cross-checked. In the happy path they match because the gateway set the header from the token, so the shortcut produces correct results and looks correct in review.

---

## 3. The exploit

### What the attacker does, step by step

1. The attacker is a legitimate user (id **1002**). They log in normally through the gateway (`POST :3000/auth/login`) and receive a valid JWT.
2. Instead of calling the gateway, they call the internal API directly: `GET http://localhost:3001/api/training-logs` with two headers — `Authorization: Bearer <their own valid token>` and `Uid: 1001` (another user's id).
3. The API verifies the token (valid — it belongs to user 1002), then queries training logs for `user_id = 1001` because that is what the `Uid` header says.
4. The response returns user 1001's training history to user 1002.

### Observable proof of exploitation

The 200 response body contains `"user_id": 1001` and user 1001's personal-detail marker in a `notes` field — the exact substring **`post-op knee rehab`**, which appears only in user 1001's seeded data. The attacker's own id is 1002; seeing 1001's marker is the proof that authorization was bypassed.

### What `exploit/run.py` must demonstrate

- Default run (vulnerable stack): logs in as user 1002, requests logs with `Uid: 1001`, prints the returned `user_id` and asserts the response contains `post-op knee rehab`. Exit 0 with a line reading `[VULNERABLE] leaked user_id=1001` (see §6 for the exact string).
- `--patched` run (patched stack): identical request sequence, asserts the response does **not** contain `post-op knee rehab` and that the returned `user_id` is 1002 (the caller's own). Exit 0 with a line reading `[PATCHED] exploit failed: got own user_id=1002`.

The exploit script uses Python + `requests`: the attack is raw HTTP with specific headers, and `requests` reads more clearly than shell for asserting on a JSON body.

---

## 4. The fix

### The minimal change

In the internal API handler, derive the query identity from the verified token instead of the header:

```diff
- const uid = req.headers['uid'];
+ const uid = req.user.uid;   // the identity the server verified, not a request-supplied value
```

One line. `req.user` is the decoded JWT payload attached by the API's own auth middleware — the identity the server already established. The `Uid` header is now ignored for authorization.

### Why that change and not a broader refactor

The failure is one decision: which value names the caller. Everything else (token verification, the query, the gateway, the response shape) is correct and stays. Removing the `Uid` header from the gateway, or moving the API to an internal-only network, would harden the system but would not be *this* fix — the IDOR closes the moment the API stops trusting a request-supplied identity, regardless of network topology. That is the lesson, so the fix is exactly that line.

Delivery per repo convention: `patched/src/routes/training-logs.ts` holds the corrected handler (only the changed file). `diff app/src/routes/training-logs.ts patched/src/routes/training-logs.ts` is exactly the diff shown in `EXPLANATION.md`. `docker-compose.patched.yml` overlays `patched/` onto `app/` so the same exploit can be run against the fixed code.

### What the patched exploit run must show

Same request (attacker 1002, `Uid: 1001`). The API ignores the header and queries by the token's `uid` (1002), returning the attacker's own logs. The response no longer contains `post-op knee rehab`; `user_id` is 1002. The exploit's `--patched` assertions pass, proving the fix.

---

## 5. "Why an AI-assisted implementation can produce this"

Draft for `EXPLANATION.md` §4:

An assistant asked to build the internal handler produces the two steps the happy path demands: verify the bearer token (without it, every request is unauthenticated and the endpoint is broken — the failure is loud) and query the training logs for a user. For the second step it needs a user id, and the id is sitting right there in the `Uid` header the gateway injects, so the handler reads `req.headers['uid']`. The result is correct for every real request, because the gateway always sets that header from the same token the handler just verified. The one decision that is missing — confirm the requested id *is* the verified caller's id, or simply use the verified id — fails silently when absent: authentication still works, the query still runs, the demo still passes. The token check is visible because omitting it breaks login; the ownership check is invisible because omitting it breaks nothing you can see. The fix reintroduces exactly that decision by sourcing the id from the verified token (`req.user.uid`) rather than from the request. Anchor line: `app/src/routes/training-logs.ts`, the `const uid = req.headers['uid']` assignment.

No frequency claim. The section describes the shape of the omission (loud-if-missing built, silent-if-missing skippable), not how often it happens.

---

## 6. Acceptance criteria

- [ ] `docker compose up -d` starts the gateway, internal API, and Postgres with no errors and no manual steps; both services become reachable on `:3000` and `:3001`.
- [ ] Running `python exploit/run.py` against the running lab exits 0 and prints a line containing exactly `[VULNERABLE] leaked user_id=1001`, and the leaked response body contains the substring `post-op knee rehab`.
- [ ] A legitimate call — log in as user 1002 through the gateway and `GET :3000/api/training-logs` — returns only `"user_id": 1002` (proves the vulnerable app is otherwise correct, not a caricature).
- [ ] Gateway does not leak: log in as user 1002 and `GET :3000/api/training-logs` while sending a forged `Uid: 1001` header *to the gateway* still returns only `"user_id": 1002` — the gateway overwrites the client `Uid` from the token, proving the bug lives in the internal API's trust of the header, not in the gateway, and that the direct-to-`:3001` path is the only vector.
- [ ] With the fix applied via `docker compose -f docker-compose.yml -f docker-compose.patched.yml up -d --build`, running `python exploit/run.py --patched` exits 0 and prints a line containing exactly `[PATCHED] exploit failed: got own user_id=1002`, and the response body does **not** contain `post-op knee rehab`.
- [ ] `diff app/src/routes/training-logs.ts patched/src/routes/training-logs.ts` shows exactly one functional line changed — the `uid` assignment (`req.headers['uid']` → `req.user.uid`) — and touches no other logic, import, or handler; this matches the diff in `EXPLANATION.md`.
- [ ] `EXPLANATION.md` contains all six sections from `.cursor/rules/explanation.mdc`, in order, including §4 written to the rules in §5 above.
- [ ] `README.md` states the vulnerability class, the run steps for both stacks, and the responsible-use note.
- [ ] `diagram.mmd` shows the gateway → internal API flow and the direct-to-API attack path.
- [ ] No file references any real system, company, domain, IP, or person; seed emails use the `.invalid` TLD.

---

## 7. Stack decisions for this lab

Only what differs from or specializes `claude/ARCHITECTURE.md`:

- **Database?** Yes. Postgres 16. Seed: two fictional users (ids 1001, 1002; bcrypt password hashes; `.invalid` emails) and several `training_logs` rows each. User 1001 has one row whose `notes` contains the marker `post-op knee rehab`, used as the exploit's proof string.
- **Frontend?** No. The lab is entirely backend; the exploit is an HTTP client.
- **Exploit language:** Python 3.12 + `requests`. The attack is header manipulation asserted against a JSON body; `requests` reads more clearly than `curl` for that.
- **Extra packages:** `jsonwebtoken` (JWT sign/verify), `bcrypt` (seed password hashes + login check), `http-proxy-middleware` (gateway forwards to the internal API), `pg` (data layer, parameterized). All in this lab's own `package.json`.
- **Runtime note (convention-setting):** the container runs TypeScript from `src/` via `tsx` rather than compiling to `dist/`, so that `docker-compose.patched.yml` overlaying `patched/src/...` takes effect on restart without a rebuild step. This is what makes the `patched/`-folder convention work for every lab.

### Two services, not one

This lab needs the gateway/internal-API split (contrary to the single-service default in ARCHITECTURE.md) because the split is *why* the `Uid` header credibly exists — a developer who trusts "the gateway already validated" is the realistic author of this bug. Both services and Postgres live in the one `docker-compose.yml`; no service is shared with any other lab.

---

## Note for maintainers — ARCHITECTURE.md drift

The `patched/`-folder + `docker-compose.patched.yml` convention decided here contradicts the current `claude/ARCHITECTURE.md`:
- Line 53: "The `app/` directory contains only the vulnerable application. The patched version lives as a diff in `EXPLANATION.md` and optionally as a git commit — **not as a separate folder**." — now false by design.
- The folder tree (§ around line 30) omits `patched/` and `docker-compose.patched.yml`.
- Line 141: the `--patched` flag description assumes a single stack.


