# AI-Era AppSec Labs

Self-contained, runnable security labs. Each lab recreates one class of application-layer vulnerability in a small, realistic stack, demonstrates it with a working exploit, fixes it with a minimal diff, and explains the full arc from architecture to mitigation.

Everything runs locally in Docker. Nothing in this repo calls external infrastructure. Every lab is a didactic construction built from scratch — not a reconstruction of any real system.

## Thesis (one sentence)

An assistant reliably implements what **fails loudly when absent** (parse the input, authenticate the caller) and can omit what **fails silently when absent** (ownership checks, server-side revalidation, network boundaries that nobody encoded in config). The happy path looks identical with or without those gaps.

## Labs

| Lab | Class | Status |
|-----|-------|--------|
| [`idor-header-auth`](labs/idor-header-auth/) | Object-level authorization: trusted `Uid` header vs JWT identity (BOLA / IDOR) | Complete |
| [`host-header-proxy-bypass`](labs/host-header-proxy-bypass/) | Direct backend exposure + Host-based virtual-host selection | Complete |

Each lab directory contains:

- `README.md` — how to run (no spoilers)
- `EXPLANATION.md` — full architecture → attack → fix arc
- `docker-compose.yml` / `docker-compose.patched.yml` — vulnerable and fixed stacks
- `exploit/run.py` — reproducible verification (`--patched` inverts the assertion)
- `diagram.mmd` — topology in Mermaid

## Quick start

Prerequisites: **Docker Desktop** (engine running), **Python 3** + `pip` for exploit scripts.

```bash
git clone https://github.com/JuanBenitez123/AI-Attack-Surface-Lab.git
cd AI-Attack-Surface-Lab/labs/<lab-name>
docker compose up -d --build
python exploit/run.py
```

See each lab's `README.md` for ports, credentials, and investigation steps.

## Responsible use

These labs are for **learning on systems you own or are explicitly authorized to test**. Run them only inside the local Docker stacks provided here. Do not point these techniques at any system without permission.

## License

MIT — see [LICENSE](LICENSE).
