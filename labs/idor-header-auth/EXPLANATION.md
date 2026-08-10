# EXPLANATION — idor-header-auth

## Architecture overview

This lab is a minimal training-log service split into three parts: a React web UI at `:3002`, a public gateway at `:3000`, and an internal API at `:3001` backed by PostgreSQL. The UI is what a normal user interacts with — log in, view your training history. It talks only to the gateway, stores its JWT in `localStorage`, and never calls the internal API directly.

The gateway handles login and proxies `/api/*` requests to the internal service. On every proxied call it verifies the bearer token, **strips any client-supplied `Uid` header**, and sets a fresh `Uid` derived from the token before forwarding. The internal API has its own JWT middleware (`app/src/middleware/auth.ts`) that attaches the decoded payload to `req.user`. In the happy path, the gateway's `Uid` and `req.user.uid` always match.

The internal API is published to the host at `:3001` so tools like Burp, `curl`, and `exploit/run.py` can reach it directly. That reachability is deliberate lab setup — the bug is what the API trusts once a request arrives, not whether the port is open. See `diagram.mmd` for the full flow.

## The attack

The attacker is a legitimate user (id **1002**). They log in through the web UI or `POST http://localhost:3000/auth/login` and receive a valid JWT. In DevTools or Burp they read that token — from Local Storage or from the `Authorization` header on any `/api/training-logs` request to the gateway.

They then bypass the gateway and call the internal API directly:

```http
GET /api/training-logs HTTP/1.1
Host: localhost:3001
Authorization: Bearer <token belonging to user 1002>
Uid: 1001
```

The internal API's auth middleware verifies the token (valid for user 1002). The handler then reads `req.headers['uid']` — which is **1001** — and queries `SELECT ... FROM training_logs WHERE user_id = $1` with that value. It never compares the header to `req.user.uid`.

The response is HTTP 200 with `"user_id": 1001` and training logs whose `notes` include **`post-op knee rehab`**, a string that exists only in user 1001's seeded data. User 1002's own logs never contain that marker. Seeing it under user 1002's session is proof that object-level authorization failed.

A learner who tries `fetch('http://localhost:3001/api/training-logs', …)` from the browser console will hit a CORS error. That is correct: the browser sandbox blocks cross-origin requests to `:3001`. Burp, `curl`, and `run.py` are independent HTTP clients — they do not enforce CORS, which is exactly how this class of bug is exploited in practice.

## Impact

An authenticated user can read any other user's training history — dates, activities, durations, and free-text notes that may contain personal or medical detail. The attacker needs only their own valid token and knowledge (or guessing) of another user's numeric id.

## Why an AI-assisted implementation can produce this

An assistant asked to build the internal handler produces the two steps the happy path demands: verify the bearer token (without it, every request is unauthenticated and the endpoint is broken — the failure is loud) and query the training logs for a user. For the second step it needs a user id, and the id is sitting right there in the `Uid` header the gateway injects, so the handler reads `req.headers['uid']`. The result is correct for every real request, because the gateway always sets that header from the same token the handler just verified. The one decision that is missing — confirm the requested id *is* the verified caller's id, or simply use the verified id — fails silently when absent: authentication still works, the query still runs, the demo still passes. The token check is visible because omitting it breaks login; the ownership check is invisible because omitting it breaks nothing you can see. The fix reintroduces exactly that decision by sourcing the id from the verified token (`req.user.uid`) rather than from the request. Anchor line: `app/src/routes/training-logs.ts`, the `const uid = req.headers['uid']` assignment.

The goal of this lab is not to show that TypeScript "allowed insecure code." The vulnerable handler is valid and type-safe under the abstractions the compiler knows. TypeScript knows `req.headers['uid']` is an HTTP header value (`string | string[] | undefined`); it does not know that value is supposed to represent the authenticated user's identity, or that it must match the `uid` in the JWT the middleware just verified. That is a **security invariant** — it belongs to application logic, not to the type system. The same applies in reverse: the fix (`req.user.uid`) is also type-safe; choosing the verified identity over the header is a semantic authorization decision the compiler cannot infer. This is exactly where automatic language protections end and developer security reasoning begins — and it is why the bug can ship in code that passes review, tests, and `strict: true` without a single type error.

## The fix

```diff
- const uid = req.headers['uid'];
+ const uid = req.user.uid;
```

Three things to keep separate:

- **Vulnerability:** `req.headers['uid']` — treats a request-controlled header as the caller's identity.
- **Fix:** `req.user.uid` — uses the identity the server derived when it verified the JWT.
- **`!` in the patched source:** a TypeScript non-null assertion (`req.user!.uid` in `patched/src/routes/training-logs.ts`). Express types `user` as optional even after `requireAuth`; the `!` satisfies `strictNullChecks`. It is not part of the security fix and does not change runtime behavior.

That single assignment was the failure point. The handler already verified *who is calling* via JWT middleware; it then used a caller-supplied header to decide *whose data to return*. Those are two separate authorization decisions, and only the first was enforced. Sourcing `uid` from `req.user` — the identity the server established when it verified the token — closes the gap. The `Uid` header becomes irrelevant for authorization.

Locking the internal API to an internal-only network would be defense in depth, but it is not this fix. The IDOR closes the moment the API stops trusting a request-supplied identity.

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
