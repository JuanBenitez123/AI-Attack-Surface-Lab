# host-header-proxy-bypass

**Vulnerability class:** Direct backend exposure combined with Host-based virtual-host selection — API5:2023 / A05:2021 / CWE-16.

A public reverse proxy is the only legitimate entry point and forwards traffic to an internal multi-vhost backend. The proxy is a real security boundary: through it, only the public site is reachable. The lab shows what happens when that boundary rests on a network-topology assumption that nothing in the stack actually enforces.

## Learning objective

**The `Host` header is a legitimate routing mechanism, not the bug.** Virtual-host selection by `Host` is how name-based hosting is supposed to work. A bypass appears only when the backend is reachable outside the proxy; `Host` then merely chooses *which* of the exposed virtual hosts answers. Remove the direct exposure and `Host` keeps working exactly as designed — without a vulnerability. The fix does not change Host routing or virtual hosting; it removes direct reachability of the backend.

Three layers stay distinct throughout:

- **Name resolution** (`/etc/hosts` or DNS) — which IP you connect to
- **IP + TCP** — which server accepts the connection
- **HTTP `Host`** — which virtual host that server should serve

## Responsible use

This lab is for **learning on systems you own or are explicitly authorized to test**. Run it only locally inside this repo's Docker stack. Do not point these techniques at any system without permission.

## Provenance

Didactic construction built from scratch. Infrastructure, hostnames, and panel content are entirely fictional. This lab does not reconstruct or reference any real system.

## Prerequisites

- **Docker Desktop** installed **and running** (wait until the engine shows as running).
- **Python 3** with `pip` (for the automated verification script).
- Free local ports: `3000`, and on the vulnerable stack also `3001`.

## Quick start (vulnerable stack)

```bash
cd labs/host-header-proxy-bypass
docker compose down
docker compose up -d --build
```

Public hostname: **`portal.lab.test`** (fictional). From the host the proxy is published at **http://localhost:3000**.

**Optional — map the public hostname locally.** The exploit and verification script use `curl`/`requests` and do not need this. A browser, however, must resolve `portal.lab.test` to your machine before it can open the public URL by name. That is **name resolution** (which IP you connect to), not the vulnerability — the bug lives in HTTP routing after the connection is open.

Add one line to your system's hosts file:

```
127.0.0.1 portal.lab.test
```

| OS | Hosts file path | How to edit |
|----|-----------------|-------------|
| **Windows** | `C:\Windows\System32\drivers\etc\hosts` | Open Notepad **as Administrator** → File → Open → paste the path above → append the line → save. Or in an elevated PowerShell: `Add-Content -Path C:\Windows\System32\drivers\etc\hosts -Value "127.0.0.1 portal.lab.test"` |
| **macOS / Linux** | `/etc/hosts` | `sudo nano /etc/hosts` (or your editor of choice), append the line, save. |

Remove the line when you are done with the lab if you do not want the name to keep resolving locally.

Then open **http://portal.lab.test:3000/**. The published port is a lab constraint (services are not bound on host :80).

## Investigate (don't skip this)

There is no attack console. Use `curl`, a browser, and ordinary Docker inspection. Walk this arc:

1. **Public application.** Hit the public hostname / proxy. Note status, body, and response headers (including lab instrumentation headers).
2. **Observe proxy behavior.** Replay the same request while changing the `Host` header. Does the response change? Is the proxy a real boundary?
3. **Inspect hostname / routing.** The public name should reach the proxy, not an origin server. `Host` and the IP you connected to are different questions.
4. **Investigate infrastructure.** Proxy and backend are different containers on the same Docker network, with **different addresses**. `docker compose ps`, `docker inspect`, and published-port mappings are legitimate lab tools — the origin address is meant to be discoverable, not guessed.
5. **Discover the backend address.** Finding that address is reconnaissance, not the vulnerability.
6. **Is it directly reachable?** From the host, can you open a TCP/HTTP connection to that origin *without* going through the proxy?
7. **Host-based virtual hosting.** If the origin answers, it still has to decide *which* site to serve. That decision is the `Host` header — legitimate routing, used every day.
8. **Reach a name the proxy never showed you.** Compare a response that came through the proxy with one that did not (instrumentation headers help). A browser that resolves an internal name to the origin will send `Host` for you; `curl` lets you set it by hand. Same phenomenon, two clients.

Form the requests yourself. The automated script below mirrors this discovery path for verification; it is not a substitute for walking the investigation once.

## Automated verification

```bash
pip install requests
python exploit/run.py
```

Expected: a line starting with `[VULNERABLE]`.

The script discovers the backend address dynamically. You can pass `--backend host:port` if you already have it.

## Patched stack

The patched compose file is **standalone** (not an overlay): Compose concatenates `ports` lists on merge, so an overlay cannot un-publish the backend port.

```bash
docker compose down
docker compose -f docker-compose.patched.yml up -d --build
python exploit/run.py --patched
```

Expected: a line starting with `[PATCHED]`.

Through the proxy, the public site behaves the same as before. The change is reachability of the backend from the host — nothing else.

## Services

| Port | Service (vulnerable) | Service (patched) |
|------|----------------------|-------------------|
| 3000 | Reverse proxy (public) | Reverse proxy (public) |
| 3001 | Backend (published — the misconfiguration) | *(not published)* |

On `labnet` the proxy and the backend have **different IPs**. Published ports are the host's window onto those containers (especially on Docker Desktop, where container IPs are often not routed to the host).

## Learn more

See [EXPLANATION.md](EXPLANATION.md) for the full architecture → attack → fix arc (including DNS vs `Host`, why discovering an IP is not the bypass, optional TLS, and what defense-in-depth still remains after the network fix).
