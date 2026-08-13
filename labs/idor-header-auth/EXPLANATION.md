# EXPLANATION — idor-header-auth

## Architecture overview

This lab is a training-log service split into three parts: a React web UI at `:3002`, a public gateway at `:3000`, and an internal API at `:3001` backed by PostgreSQL. The UI is what a normal user interacts with — log in, view your private training history, and open a weekly leaderboard that ranks athletes by total minutes in the last seven days. It talks only to the gateway, stores its JWT in `localStorage`, and never calls the internal API directly.

User identifiers are opaque UUID v4 values. The **same** string is the Postgres primary key, the JWT claim `uid`, the gateway-injected `Uid` header, the `user_id` / leaderboard `uid` fields in JSON, and the athlete id shown in the UI. The leaderboard returns only public aggregates (`rank`, `display_name`, `uid`, `total_minutes`) — never private notes — but those UUIDs are enough for an attacker who already has a session.

The gateway handles login (HS256 JWT) and proxies `/api/*` to the internal service. On every proxied call it verifies the bearer token, **strips any client-supplied `Uid` header**, and sets a fresh `Uid` derived from the token before forwarding. The internal API has its own JWT middleware (`app/src/middleware/auth.ts`) that attaches the decoded payload to `req.user`. In the happy path, for private training logs, the gateway's `Uid` and `req.user.uid` always match — so a missing ownership check is invisible.

The internal API is published to the host at `:3001` so Burp, `curl`, and `exploit/run.py` can reach it. That reachability is lab setup; the bug is what the API trusts once a request arrives. See `diagram.mmd`.

## The attack

Authentication answers *who is calling*. Authorization answers *whose object may they read*. This lab enforces the first and skips the second on the private logs endpoint.

The learner signs in as Jordan (`jordan.cyclist@training.invalid`) through the UI or `POST http://localhost:3000/auth/login` and receives a valid HS256 JWT. In DevTools they can decode the payload (jwt.io or Local Storage → middle segment of the token) and see their own `uid` — for example `a3f8c2e1-9b4d-4e6a-8c1f-2d7e5b9a0c4f`. Editing that claim and replaying the token yields `401`: the signature binds the payload. **The exploit never modifies the JWT.** Forging the token would be a different bug class; here the token stays legitimate.

Next they inspect a normal `GET /api/training-logs` to the gateway. Identity appears in two places that usually agree: the verified JWT and the `Uid` header the gateway injects from that same token. That duplication is the trust-boundary seam.

Then they use a legitimate product feature: **Weekly Leaderboard** (`GET /api/leaderboard`). The response lists other athletes, including Alex Runner with uid `7b2e9d4a-1c8f-4a3b-9e6d-5f1a8c0b3e7d`. No guessing, no admin panel, no README cheat — the UUID is product data.

Hypothesis: if the internal API selects private rows from `Uid` rather than from `req.user.uid`, a direct call to `:3001` with the learner's own Bearer token and a forged `Uid` should return Alex's logs.

```http
GET /api/training-logs HTTP/1.1
Host: localhost:3001
Authorization: Bearer <token belonging to Jordan — unmodified>
Uid: 7b2e9d4a-1c8f-4a3b-9e6d-5f1a8c0b3e7d
```

The internal API's auth middleware verifies the token (valid for Jordan). The handler then reads `req.headers['uid']` — Alex's UUID — and queries `SELECT ... FROM training_logs WHERE user_id = $1` with that value. It never compares the header to `req.user.uid`.

The response is HTTP 200 with `"user_id": "7b2e9d4a-1c8f-4a3b-9e6d-5f1a8c0b3e7d"` and notes containing **`post-op knee rehab`**, a string that exists only in Alex's seeded data. Jordan's own logs never contain that marker.

Why the happy path does not reveal the bug: every browser request goes through the gateway, which always overwrites `Uid` from the verified token. Integration tests that only hit `:3000` see correct, per-user data. The failure appears only when identity in the header is allowed to diverge from identity in the token — which requires reaching the internal API without the gateway's always-overwrite, or any future path that sets `Uid` incorrectly.

A learner who tries `fetch('http://localhost:3001/…')` from the console hits CORS. That is correct: the browser sandbox blocks it; Burp, `curl`, and `run.py` do not.

`exploit/run.py` automates the same path: login → decode own `uid` from the JWT (read-only) → discover another uid from `/api/leaderboard` → direct `GET :3001/api/training-logs` with forged `Uid`. It does not hardcode the victim UUID to drive the attack.

## Impact

An authenticated user can read any other user's training history — dates, activities, durations, and free-text notes that may contain personal or medical detail — once they know that user's UUID. Opaque IDs raise the cost of blind guessing, but a normal feature that lists athletes (leaderboard, directory, share links) supplies the missing identifier. The attacker needs only their own valid token and a discovered `uid`.

## Why an AI-assisted implementation can produce this

An assistant asked to build the internal handler produces the two steps the happy path demands: verify the bearer token (without it, every request is unauthenticated and the endpoint is broken — the failure is loud) and query the training logs for a user. For the second step it needs a user id, and the id is sitting right there in the `Uid` header the gateway injects, so the handler reads `req.headers['uid']`. The result is correct for every real request through the gateway, because the gateway always sets that header from the same token the handler just verified. The one decision that is missing — confirm the requested id *is* the verified caller's id, or simply use the verified id — fails silently when absent: authentication still works, the query still runs, the demo still passes. The token check is visible because omitting it breaks login; the ownership check is invisible because omitting it breaks nothing you can see on the happy path. The fix reintroduces exactly that decision by sourcing the id from the verified token (`req.user.uid`) rather than from the request. Anchor line: `app/src/routes/training-logs.ts`, the `const uid = req.headers['uid']` assignment.

The goal of this lab is not to show that TypeScript "allowed insecure code." The vulnerable handler is valid and type-safe under the abstractions the compiler knows. TypeScript knows `req.headers['uid']` is an HTTP header value; it does not know that value is supposed to represent the authenticated user's identity, or that it must match the `uid` in the JWT the middleware just verified. That is a **security invariant** — application logic, not the type system. Choosing `req.user.uid` over the header is a semantic authorization decision the compiler cannot infer.

## The fix

```diff
- const uid = req.headers['uid'];
+ const uid = req.user.uid;
```

Three things to keep separate:

- **Vulnerability:** `req.headers['uid']` — treats a request-controlled header as the caller's identity.
- **Fix:** `req.user.uid` — uses the identity the server derived when it verified the JWT.
- **`!` in the patched source:** a TypeScript non-null assertion (`req.user!.uid` in `patched/src/routes/training-logs.ts`). Express types `user` as optional even after `requireAuth`; the `!` satisfies `strictNullChecks`. It is not part of the security fix and does not change runtime behavior.

That single assignment was the failure point. The handler already verified *who is calling*; it then used a caller-supplied header to decide *whose data to return*. Sourcing `uid` from `req.user` closes the gap. The `Uid` header becomes irrelevant for authorization. Locking `:3001` to an internal network would be defense in depth, but it is not this fix.

## Hardened code

```typescript
router.get('/', requireAuth, async (req, res) => {
  const uid = req.user!.uid; // semantically req.user.uid — see "The fix" above

  try {
    const result = await pool.query(
      `SELECT id, date, activity, duration_min, notes
       FROM training_logs
       WHERE user_id = $1
       ORDER BY date DESC`,
      [uid]
    );

    res.json({
      user_id: uid,
      logs: result.rows.map((row) => ({
        id: row.id,
        date: row.date,
        activity: row.activity,
        duration_min: row.duration_min,
        notes: row.notes,
      })),
    });
  } catch {
    res.status(500).json({ error: 'Failed to fetch training logs' });
  }
});
```
