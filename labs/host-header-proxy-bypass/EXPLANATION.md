# EXPLANATION — host-header-proxy-bypass

## Architecture

This lab is a two-container stack on a shared Docker network (`labnet`, subnet `172.28.20.0/24`):

| Role | Container | labnet IP | Host publish (vulnerable) |
|------|-----------|-----------|---------------------------|
| Public edge | `proxy` (nginx :80) | `172.28.20.10` | `:3000` |
| Origin | `backend` (Apache :80 / :443) | `172.28.20.20` | `:3001` → :80 |

**Proxy IP ≠ backend IP.** The public hostname is `portal.lab.test`. It must resolve to the **proxy**, not to the origin:

```
portal.lab.test  →  proxy (172.28.20.10 / host :3000)
                      ↓  proxy_pass, Host pinned to portal.lab.test
                   backend (172.28.20.20)
                      ↓
                   public vhost
```

Apache hosts four name-based virtual hosts, selected solely by `Host`:

| ServerName | Role |
|------------|------|
| `portal.lab.test` | Public portal (first vhost = Apache default) |
| `admin.lab.test` | Larkfield Admin Console (fictional) |
| `ci.lab.test` | ForgeCI (fictional) |
| `db.lab.test` | TableDesk (fictional) |

The proxy forwards every request with `proxy_set_header Host portal.lab.test;`. Through the proxy, Apache always receives the public hostname and always serves the public vhost.

On the **vulnerable** stack the backend is *also* published to the host as `:3001`. On the **patched** stack that publish is removed; the proxy still reaches `172.28.20.20` on `labnet`, but the host does not. See `diagram.mmd`.

There is no application authentication on the backend. Panels are static HTML. Lab headers `X-Lab-Vhost` and `X-Lab-Route` are instrumentation, not part of the bug.

## The trust boundary

The security story of this stack is a single sentence that appears in no config file:

> Only the proxy can reach the backend.

Nginx is correct in isolation (it pins `Host` and never routes to internal names). Apache is correct in isolation (it selects vhosts by `Host`, which is what name-based hosting is for). `docker-compose.yml` looks correct in isolation (services talk on `labnet` with distinct IPs). The insecurity is **emergent from composition**: publishing `3001:80` on the backend silently falsifies the network assumption the rest of the design relies on. No single component "forgets auth"; the topology leaks.

## Virtual hosting and why `Host` is legitimate

Apache's name-based virtual hosts are selected by matching the request's `Host` header to each `<VirtualHost>` `ServerName`. The first vhost (`portal.lab.test`) is the default when the header does not match — so a direct hit with an unknown Host still returns the public page, not an internal one. Each vhost emits `X-Lab-Vhost`; responses that passed through nginx also carry `X-Lab-Route: proxy`.

**The `Host` header is a legitimate routing mechanism, not the bug.** The bypass exists because the backend is directly reachable; `Host` merely chooses *which* of the exposed virtual hosts answers. Remove the direct exposure and `Host` keeps working exactly the same — without a vulnerability. The fix does not touch `Host` handling or virtual hosting; both remain intact and correct.

(An alternative proxy design would allowlist `server_name` on nginx instead of pinning the upstream `Host`. That also works, but is leakier with `default_server`. This lab pins upstream `Host` so the boundary is unambiguous. The fix does not change that choice — proxy behavior is identical on vulnerable and patched stacks.)

## DNS / /etc/hosts vs HTTP Host

These are three different questions. Mixing them up makes the lab look like "Host header magic." It is not.

**`/etc/hosts` (or DNS)** answers: *to which IP do I open a TCP connection?*

**IP + TCP** answers: *which process on which machine accepted that connection?*

**`Host: admin.lab.test`** answers: *once I am talking HTTP to that process, which virtual host should it serve?*

```
admin.lab.test
      │
      │  /etc/hosts  (name → IP)
      ▼
172.28.20.20          or, from Docker Desktop, 127.0.0.1:3001
      │
      │  TCP connection
      ▼
Apache on the backend
      │
      │  Host: admin.lab.test
      ▼
admin VirtualHost  →  Larkfield Admin Console
```

A browser does not let you forge `Host` independently of the URL. If the URL host is `admin.lab.test`, the browser sends `Host: admin.lab.test`. What you *can* change locally is **where that name points**. That is what `/etc/hosts` is for. It is optional in this lab — `curl -H "Host: …"` sets the header without touching the hosts file.

On Docker Desktop (Windows/Mac), container IPs on `labnet` are often **not** routed to the host. The host-side address of the same backend is the published mapping `127.0.0.1:3001`. Same server, different window. A hosts line of `127.0.0.1 admin.lab.test` plus **http://admin.lab.test:3001/** is the practical browser path there. On Linux with a reachable bridge, `172.28.20.20 admin.lab.test` plus **http://admin.lab.test/** (port 80) is the closer analogue of production.

`admin.lab.test` must **not** resolve to the backend in the initial, legitimate setup. Only the public name should point at the proxy. Changing resolution is a deliberate investigation step.

## What discovering the backend address is (and is not)

Inspecting compose (`docker compose ps`, `docker inspect`, `docker compose port backend 80`) is how you learn that the origin is a **different address** from the proxy. That is reconnaissance.

**Discovering the address is not the bypass.** It is the step that lets you *try* to skip the frontier. The bypass happens only when that address is **directly reachable from the host** *and* the backend accepts a request whose `Host` selects a vhost that should only have been available behind the proxy.

## How the bypass works

Legitimate path — the client never talks to the origin:

```
Browser / curl
   │  portal.lab.test  (resolves to the proxy)
   ▼
Proxy
   │  Host pinned → portal.lab.test
   ▼
Apache  →  public vhost
```

```bash
curl -i http://localhost:3000/
# X-Lab-Vhost: portal
# X-Lab-Route: proxy

curl -i http://localhost:3000/ -H "Host: admin.lab.test"
# still X-Lab-Vhost: portal  ← boundary holds
```

Bypass path — the client skips the proxy. `Host` can be the same string a browser would send for that name; what changed is the **destination**:

```
Browser / curl
   │  admin.lab.test  (resolution pointed at the origin)
   ▼
Backend directly
   │  Host: admin.lab.test
   ▼
Apache  →  admin vhost
```

```bash
# Same phenomenon, two clients.

# 1) curl: you control Host independently of DNS
curl -i http://127.0.0.1:3001/ -H "Host: admin.lab.test"
# X-Lab-Vhost: admin
# (no X-Lab-Route: proxy)

curl -i http://127.0.0.1:3001/ -H "Host: ci.lab.test"
# X-Lab-Vhost: ci

curl -i http://127.0.0.1:3001/ -H "Host: db.lab.test"
# X-Lab-Vhost: db

# If labnet is routed to your host:
curl -i http://172.28.20.20/ -H "Host: admin.lab.test"
```

### Open the panels in a browser

`curl -H "Host: …"` proves the same bypass. Editing the hosts file lets you **see** the internal panels in a browser, because the browser sends `Host` from the URL. You are not forging a header; you are pointing the name at the origin.

This is optional. It is not the vulnerability. `/etc/hosts` only answers *which IP to connect to*. The bypass is that the backend is published on the host (`:3001` on the vulnerable stack). On the patched stack those URLs fail (connection refused) even with the same hosts file.

**1. Bring up the vulnerable stack** (`docker compose up -d --build` from this lab directory). Confirm `http://localhost:3001/` answers (any Host still gets the public page by default — that only means Apache is reachable).

**2. Edit the hosts file** (needs administrator / root):

| OS | File |
|----|------|
| Windows | `C:\Windows\System32\drivers\etc\hosts` (open Notepad **as administrator**) |
| macOS / Linux | `/etc/hosts` |

Add these lines and save:

```
127.0.0.1 portal.lab.test
127.0.0.1 admin.lab.test
127.0.0.1 ci.lab.test
127.0.0.1 db.lab.test
```

On Docker Desktop the container IP `172.28.20.20` is usually **not** reachable from the host. `127.0.0.1` is the correct mapping: `:3000` is the proxy, `:3001` is the backend. If your OS can route to `labnet`, you may instead use `172.28.20.20` for the internal names and omit the port (Apache then listens on :80).

**3. Open these URLs** — the **`:3001` is required** on Docker Desktop. Without it, the browser hits host port 80, not the container.

| URL | Connects to | What you should see |
|-----|-------------|---------------------|
| http://portal.lab.test:3000/ | proxy (legitimate) | Northwind public portal (`X-Lab-Route: proxy`) |
| http://admin.lab.test:3001/ | backend, skip proxy | Larkfield Admin Console |
| http://ci.lab.test:3001/ | backend, skip proxy | ForgeCI |
| http://db.lab.test:3001/ | backend, skip proxy | TableDesk |

DevTools → Network: the request to `:3001` has `Host: admin.lab.test:3001` (or `admin.lab.test`) and **no** `X-Lab-Route: proxy`. That is the browser doing the same thing as `curl http://127.0.0.1:3001/ -H "Host: admin.lab.test"`.

**Do not use `:3000` for the internal names.** `http://admin.lab.test:3000/` still hits the proxy; the pin rewrites `Host` to `portal.lab.test` and you get the public site. The destination has to be the backend.

The public page plants subtle recon breadcrumbs (an HTML comment and a hidden stale link naming the internal hosts) so discovery is an investigation, not a spoiler in the README.

`exploit/run.py` automates: public hostname → proxy baseline → Host through proxy → backend discovery → reachability → vhost enumeration → `[VULNERABLE]` / `[PATCHED]`.

## Why the happy path does not reveal the failure

Every legitimate client talks only to the proxy. The proxy always pins `Host` to `portal.lab.test`, so functional tests of the public path see the public site whether or not `:3001` is published. The failure is **silent**: nothing on the intended path changes when the bug is present. Only a client that reaches the backend *without* the proxy — or a topology check that the backend must not be host-reachable — would notice.

## Impact

Direct access to the internal vhosts exposes fictional but category-realistic data:

| Vhost | Panel | What leaks |
|-------|--------|------------|
| `admin.lab.test` | Larkfield Admin Console | User directory, configuration, feature flags, a "danger zone" |
| `ci.lab.test` | ForgeCI | Pipelines, builds, deploy history, a workspace deploy token (`forgeci-deploy-tok_f7a3c91e2b84d06f`) |
| `db.lab.test` | TableDesk | Schema / table listing (`users`, `api_keys`) and sample rows |

Impact classes: account/config control surface, secret/supply-chain exposure, and data exposure — all from skipping a network boundary that was assumed, not enforced. The panels are static; the exercise ends when the internal vhost is visible.

## The fix

The minimal fix is network isolation: stop publishing the backend to the host.

```diff
   backend:
     build: ./backend
-    ports:
-      - "3001:80"          # THE BUG: backend published to the host.
     networks:
       labnet:
         ipv4_address: 172.28.20.20
```

That is the entire behavioral diff between `docker-compose.yml` and `docker-compose.patched.yml`. The proxy config, Apache vhosts, TLS listener, and HTML are unchanged. Through `:3000` behavior is identical (invariant I1). Direct `:3001` becomes connection refused (I2). From inside the proxy container the internal vhosts still answer (I3) — proving the fix is **isolation**, not deletion:

```bash
docker compose -f docker-compose.patched.yml exec proxy \
  curl -s -D- -H 'Host: admin.lab.test' http://backend/
# X-Lab-Vhost: admin
```

The patched file is standalone (not a Compose overlay) because Compose concatenates `ports` lists on merge — `ports: []` in an overlay does not un-publish the base port.

## Defense in depth / what is still wrong

Network isolation closes *this* instance of the bypass. It does not fix the architectural smell underneath: the internal vhosts still treat **network position as authentication**. There is no login on Larkfield, ForgeCI, or TableDesk — they assume "if you can reach me, you are trusted." After the fix, only the proxy (and other `labnet` peers) can reach them, but that is still position-as-auth. A second layer — real access control on each sensitive surface — would still be required in a production design. This lab names that gap on purpose and does **not** ship a second auth stack, so the root-cause lesson (reachability) stays sharp.

Optional hardening beyond the minimal diff: mark `labnet` as `internal: true` and attach the proxy to a second non-internal network for its public port, so even a future mistaken `ports:` publish cannot escape the internal network as easily.

## HTTPS / TLS (optional, not the focus)

HTTP is the primary path. The backend also listens on **443** with a **self-signed** certificate for the fictional `*.lab.test` names. That port is **not** published to the host, so the compose fix stays "remove `ports`" and TLS does not become a second lab.

What TLS is here: a handshake that authenticates the server (weakly, with a lab cert) and encrypts the bytes of the HTTP conversation inside the TCP connection. It does **not** replace name resolution, and it does **not** replace the HTTP `Host` header.

- The hostname still matters during TLS (SNI / certificate SAN).
- After the handshake, HTTP `Host` still selects the Apache virtual host.
- Encrypting the path to the origin does not close a reachability hole. If you can complete TCP (and TLS) to the backend, you are still past the proxy.

Optional check from the proxy container (ignore the self-signed warning):

```bash
docker compose exec proxy curl -k -s -D- -H 'Host: admin.lab.test' https://backend/
# X-Lab-Vhost: admin
```

## Why an AI-assisted implementation can produce this

An assistant asked to stand up "nginx in front of Apache with several vhosts" can produce three files that each look correct: an nginx config that proxies and pins `Host`, an Apache config that serves name-based vhosts, and a Compose file that puts both services on one network and publishes the ports the developer wants to click. Each file satisfies its local happy path — the proxy returns the public site, the vhosts respond to the right names, Compose brings the stack up. The security property **"only the proxy reaches the backend"** is not expressed in any one of those files, so nothing generated is "wrong" under a per-file review, and the composed system is still insecure. That is the repo's silent-failure pattern applied to **composition** rather than to a single handler line: the legitimate path looks identical with or without the leak. The place the assumption breaks is the backend publish line `ports: "3001:80"` in `docker-compose.yml`. The fix reintroduces exactly the missing decision — do not make the backend host-reachable — without changing Host routing or virtual hosting.
