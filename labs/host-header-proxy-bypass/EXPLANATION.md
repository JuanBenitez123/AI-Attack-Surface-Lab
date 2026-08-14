# EXPLANATION — host-header-proxy-bypass

## Architecture overview

This lab is a two-container stack on a shared Docker network (`labnet`, subnet `172.28.20.0/24):


| Role        | Container                     | labnet IP      | Host publish (vulnerable) |
| ----------- | ----------------------------- | -------------- | ------------------------- |
| Public edge | `proxy` (nginx :80)           | `172.28.20.10` | `:3000`                   |
| Origin      | `backend` (Apache :80 / :443) | `172.28.20.20` | `:3001` → :80             |


**Proxy IP ≠ backend IP.** The public hostname is `portal.lab.test`. It must resolve to the **proxy**, not to the origin:

```
portal.lab.test  →  proxy (172.28.20.10 / host :3000)
                      ↓  proxy_pass, Host pinned to portal.lab.test
                   backend (172.28.20.20)
                      ↓
                   public vhost
```

Apache hosts four name-based virtual hosts, selected solely by the HTTP `Host` header:


| ServerName        | Role                                         |
| ----------------- | -------------------------------------------- |
| `portal.lab.test` | Public portal (first vhost = Apache default) |
| `admin.lab.test`  | Larkfield Admin Console (fictional)          |
| `ci.lab.test`     | ForgeCI (fictional)                          |
| `db.lab.test`     | TableDesk (fictional)                        |


The proxy forwards every request with `proxy_set_header Host portal.lab.test;`. Through the proxy, Apache always receives the public hostname and always serves the public vhost — regardless of what `Host` the client sent to nginx.

On the **vulnerable** stack the backend is *also* published to the host as `:3001`. On the **patched** stack that publish is removed; the proxy still reaches `172.28.20.20` on `labnet`, but the host cannot. See `diagram.mmd`.

There is no application authentication on the backend. Panels are static HTML. Lab headers `X-Lab-Vhost` and `X-Lab-Route` are instrumentation, not part of the bug.

The security story of this stack is a single sentence that appears in no config file: *only the proxy can reach the backend.* Nginx is correct in isolation (it pins `Host`). Apache is correct in isolation (it selects vhosts by `Host`, which is what name-based hosting is for). `docker-compose.yml` looks correct in isolation (services talk on `labnet` with distinct IPs). The insecurity is **emergent from composition**: publishing `3001:80` on the backend silently falsifies the network assumption the rest of the design relies on.

**The** `Host` **header is a legitimate routing mechanism, not the bug.** The bypass exists because the backend is directly reachable; `Host` merely chooses *which* of the exposed virtual hosts answers. Remove the direct exposure and `Host` keeps working exactly the same — without a vulnerability. The fix does not touch `Host` handling or virtual hosting; both remain intact and correct.

## The attack

The investigation follows three separable layers. Mixing them up makes the lab look like "Host header magic." It is not. `/etc/hosts` **(or DNS)** answers: *to which IP do I open a TCP connection?* **IP + TCP** answers: *which process accepted that connection?* `Host: admin.lab.test` answers: *once I am talking HTTP to that process, which virtual host should it serve?*

```
admin.lab.test
      │
      │  /etc/hosts  (name → IP)
      ▼
127.0.0.1:3001       or, if labnet is routed, 172.28.20.20:80
      │
      │  TCP connection
      ▼
Apache on the backend
      │
      │  Host: admin.lab.test
      ▼
admin VirtualHost  →  Larkfield Admin Console
```

A learner starts where a normal user would — the public surface. `curl -i http://localhost:3000/` returns `X-Lab-Vhost: portal` and `X-Lab-Route: proxy`. Nginx pinned upstream `Host` to `portal.lab.test` before Apache saw the request. Replaying with an internal name through the proxy changes nothing:

```bash
curl -i http://localhost:3000/ -H "Host: admin.lab.test"
# X-Lab-Vhost: portal
# X-Lab-Route: proxy
```

Still the public site. Through `:3000` you cannot select the admin vhost. With a hosts entry (`127.0.0.1 portal.lab.test`), **[http://portal.lab.test:3000/](http://portal.lab.test:3000/)** hits the same nginx — two ways to reach the proxy, neither exposing internal vhosts.

Next comes infrastructure reconnaissance: `docker compose ps`, `docker inspect`, `docker compose port backend 80`. The origin is a **different address** from the proxy — `172.28.20.10` vs `172.28.20.20`. On Docker Desktop (Windows/Mac), container IPs on `labnet` are often **not** routed to the host; the host-side window onto the same backend is `127.0.0.1:3001`. **Discovering the address is not the bypass** — it is reconnaissance. The bypass happens only when that address is **directly reachable from the host** and Apache accepts a request whose `Host` selects a vhost that should only have been available behind the proxy. Confirm with `curl -i http://127.0.0.1:3001/` (TCP succeeds on the vulnerable stack; connection refused on patched).

Connecting directly to the backend skips the proxy. The attacker controls the `Host` that reaches Apache:

```http
GET / HTTP/1.1
Host: admin.lab.test
```

```bash
curl -i http://127.0.0.1:3001/ -H "Host: admin.lab.test"
```

Response:

```
HTTP/1.1 200 OK
Server: Apache/2.4.68 (Unix) OpenSSL/3.5.6
X-Lab-Vhost: admin
Content-Type: text/html
```

No `X-Lab-Route: proxy`. Body contains the Larkfield Admin Console — user directory, configuration, feature flags, and marker `danger-zone-wipe-tenants`. If `labnet` is routed to your host: `curl -i http://172.28.20.20/ -H "Host: admin.lab.test"` — same mechanism, different TCP destination.

A browser does not let you forge `Host` independently of the URL. If the URL is `http://admin.lab.test:3001/`, the browser sends `Host: admin.lab.test`. What you change locally is **where that name points** via `/etc/hosts` (Windows: `C:\Windows\System32\drivers\etc\hosts` as administrator; macOS/Linux: `/etc/hosts`):

```
127.0.0.1 portal.lab.test
127.0.0.1 admin.lab.test
127.0.0.1 ci.lab.test
127.0.0.1 db.lab.test
```

Open **[http://admin.lab.test:3001/](http://admin.lab.test:3001/)** for Larkfield, **[http://ci.lab.test:3001/](http://ci.lab.test:3001/)** for ForgeCI, **[http://db.lab.test:3001/](http://db.lab.test:3001/)** for TableDesk. `:3001` **is required** on Docker Desktop — without it the browser hits host port 80, not the container. DevTools → Network: no `X-Lab-Route: proxy` on `:3001` requests. **Do not use** `:3000` **for internal names** — `http://admin.lab.test:3000/` still hits the proxy and returns the public site. On the patched stack, the same URLs fail with connection refused.

HTTP is the primary path. The backend also listens on **443** with a self-signed `*.lab.test` certificate (not published to the host). TLS encrypts the conversation and validates the name during handshake (SNI); it does **not** replace HTTP `Host` selection or close a reachability hole. Optional from the proxy container: `docker compose exec proxy curl -k -s -D- -H 'Host: admin.lab.test' https://backend/` → `X-Lab-Vhost: admin`. HTTPS on the origin does not change the bypass class.

The same direct path selects other internal vhosts:

```bash
curl -i http://127.0.0.1:3001/ -H "Host: ci.lab.test"
# X-Lab-Vhost: ci  — body includes forgeci-deploy-tok_f7a3c91e2b84d06f

curl -i http://127.0.0.1:3001/ -H "Host: db.lab.test"
# X-Lab-Vhost: db  — body includes tables exposed: users, api_keys
```

Any internal vhost answering with its own `X-Lab-Vhost` (≠ `portal`) and no `X-Lab-Route: proxy` proves the bypass. Why the happy path hides the failure: every legitimate client talks only to the proxy; functional tests of `:3000` see the public site whether or not `:3001` is published. The public page plants subtle recon breadcrumbs (HTML comment, hidden stale link). `exploit/run.py` automates this arc end to end.

## Impact

Direct access to the backend allows an attacker who discovers a reachable origin to bypass the proxy and select any exposed Apache virtual host by controlling `Host`, exposing the fictional Larkfield Admin Console, ForgeCI, and TableDesk. In the lab this exposes account/configuration data, a deploy token, and database metadata — demonstrating configuration-control, secret/supply-chain, and data-exposure impact caused by bypassing the intended network boundary.

## Why an AI-assisted implementation can produce this

An AI coding assistant can produce an nginx configuration that correctly pins the upstream Host, an Apache configuration that correctly implements name-based virtual hosts, and a Compose configuration that places both services on the same network. Each component satisfies its local functional requirement. The missing decision is the topology invariant that only the proxy may reach the backend. In this lab, that shortcut is the ports: "3001:80" mapping on the backend service: it makes the origin host-reachable even though the rest of the architecture assumes that it is internal. The fix therefore does not modify Host handling or virtual-host configuration; it removes that publication and restores the missing reachability constraint.

## The fix

```diff
   backend:
     build: ./backend
-    ports:
-      - "3001:80"          # THE BUG: backend published to the host.
     networks:
       labnet:
         ipv4_address: 172.28.20.20
```

The failure point is the ports mapping: it exposes Apache directly on the host, creating a second path that bypasses nginx. Removing that mapping leaves the backend reachable from the proxy over labnet while eliminating the host-to-backend path that makes the bypass possible.

## Hardened code

```yaml
  backend:
    build: ./backend
    networks:
      labnet:
        ipv4_address: 172.28.20.20
```

