# AI-Era AppSec Labs

> Working title. Repo slug: `ai-appsec-labs`. Alternatives worth considering: `agentic-appsec-labs`, `insecure-by-generation`.

A collection of self-contained, runnable security labs. Each lab recreates one class of vulnerability in a small, realistic application, demonstrates it with a working exploit, fixes it as a minimal diff, and explains the whole arc from architecture to mitigation. Every lab is a didactic construction built from scratch — never a reconstruction of a real system.

Everything runs locally in Docker. Nothing touches infrastructure that isn't part of this repo.

---

## 1. Thesis

Software development changed hands. Anyone with an idea can now ship a working app in a weekend using agentic AI coding tools. The speed is real — and so is a side effect that is rarely discussed: when an agent writes the code and no one reviews the security layer, whole classes of vulnerability get shipped without the builder ever knowing they left the door open.

This isn't a claim that AI writes insecure code on purpose. It's that AI changed *who* writes the code, and with that, *where* the bugs appear. The sharpest way to state it: an assistant reliably implements what fails loudly when absent — the endpoint must parse the input, the caller must authenticate, or nothing works — and can omit what fails silently when absent: the ownership check on an object, the server-side revalidation of a client-supplied value, the explicit output shape that stops the whole model from leaking. The happy path looks identical with or without those. That asymmetry — loud-if-missing gets built, silent-if-missing can be skipped — is the seam this repo maps.

Each lab carries a short section tracing how an AI-assisted implementation of *that specific pattern* could land the bug — describing the mechanism, never a frequency. See §5 for how that section is written.

This repo is a catalog of those patterns, each one built, broken, and fixed in a safe local environment. The framing throughout is **"this is how this class of vulnerability works and how it's fixed,"** never "look what I found."

---

## 2. Principles (non-negotiable)

These govern every lab and every piece of writing in this repo.

- **Didactic constructions, never real-system references.** Every lab is built from scratch to teach a *class* of vulnerability. No lab is a reconstruction of a confirmed finding, and no lab ever names, references, describes, or hints at any real system. The honest provenance of the whole catalog is identical: "a didactic lab that recreates a real-world class of vulnerability in a controlled environment, with no reference to any system." This framing is true in both directions — it neither claims a real system was breached nor pretends the material is generic tutorial filler. Keep it uniform across every lab so no single label stands out by contrast.
- **One lab = one vulnerability class.** If the same class shows up in several forms, pick the single clearest instance and build that. Depth over breadth.
- **Local-only, by design.** Every lab runs entirely inside its own Docker Compose stack. No lab makes a network call to anything outside itself. This is what makes the repo legal without asterisks, and it's a feature, not a limitation — it's stated up front in each lab.
- **The fix is a minimal, narrated diff.** Not two parallel folders to eyeball. The vulnerable version and the fix differ by the smallest possible change, presented as a diff with an explanation of why *that* line was the failure point. Anyone can paste vulnerable code next to safe code; pointing at the exact line where trust breaks is the thing that demonstrates understanding.
- **Everything is reproducible.** If a claim can't be demonstrated by running something in the repo, it doesn't go in. No theoretical findings, no "potential," no severity theater, no framework-mapping for its own sake.
- **Responsible-use banner everywhere.** Each lab's README and startup output reminds the user this is for learning on systems they own or are authorized to test. The tool models the discipline it teaches.

---

## 3. Scope

**In scope:** web and mobile *application-layer* vulnerabilities — the bugs that appear in the code an agentic tool generates. Access control, business logic, authentication and session design, data exposure, insecure update/integrity flows, misconfiguration, injection at the app layer.

**Out of scope:** network/infrastructure pentesting, binary exploitation and memory corruption, malware, IoT/hardware, and anything requiring a real remote target. These are different domains and dilute the thesis. If a lab idea doesn't answer *"does this illustrate a pattern that appears when someone builds an app with AI and skips the security layer?"* — it's out.

---

## 4. Lab catalog

Ordered by tier. Tier 1 leads the repo — these are the differentiators. Tier 2 is expected, solid breadth. Tier 3 rounds out OWASP coverage. The OWASP column uses the correct app-layer taxonomy (API Security Top 10 2023 / Web Top 10 2021) — deliberately, in place of any intrusion-focused framework.

### Tier 1 — Differentiators

| Lab | Class | OWASP / CWE |
|-----|-------|-------------|
| `idor-header-auth` | Object-level authorization: a request-controlled identifier (e.g. a `Uid` header) is trusted and never cross-checked against the identity in the token. | API1:2023 BOLA / A01 |
| `client-trusted-values` | Business logic: the server trusts values computed client-side (an order total, a quantity) instead of recomputing or validating them server-side. | API6:2023 / A04 Insecure Design |
| `insecure-ota-updates` | Software & data integrity: a React Native / Expo OTA update mechanism ships without code signing, without update-signature freshness validation (replay), and without rollback protection. | A08:2021 |
| `excessive-data-exposure` | Object-property-level authorization: a profile endpoint returns the entire underlying object — internal fields, config, even an AI assistant's system prompt — where a handful of fields were needed. | API3:2023 BOPLA |

### Tier 2 — Core

| Lab | Class | OWASP / CWE |
|-----|-------|-------------|
| `secrets-in-client` | Third-party API tokens hardcoded or exposed in the frontend/bundle — "shipped in the client" means "public." | A02:2021 / CWE-798 |
| `session-design-csrf` | A redundant session cookie alongside a bearer token, and/or `SameSite=None`, letting the backend accept the cookie as auth → CSRF. | A01:2021 / CWE-352 |
| `open-redirect` | An unvalidated `redirect` parameter enables phishing under a legitimate domain. | A01:2021 / CWE-601 |
| `page-level-authz` | An admin UI served without auth even though its APIs return 401 — protecting the endpoint isn't protecting the view. | API5:2023 / A01 |
| `host-header-proxy-bypass` | A reverse proxy routes to internal backends based on a caller-controlled `Host` header, treating a transport metadatum as an authorization decision; internal services assume "behind the proxy" means "authenticated." | API5:2023 / A05:2021 / CWE-16 |

### Tier 3 — Commodity

| Lab | Class | OWASP / CWE |
|-----|-------|-------------|
| `rate-limit-and-enum` | No rate limiting on auth, paired with differential responses that reveal whether an account exists. | API4:2023 + A07:2021 |
| `security-misconfig` | Directory listing, sensitive files served, verbose errors, routes leaked in `robots.txt` — the server over-shares. | A05:2021 / API8 |
| `broken-xss-sanitizer` | A hand-rolled single-pass regex sanitizer that is bypassable by design — client-side sanitization as theater. | A03:2021 / CWE-79 |

### A note on provenance (applies to every lab)

All labs, across all tiers, are didactic constructions built from scratch — none is a reconstruction of a confirmed real-world finding. `host-header-proxy-bypass` is called out in the design note below because its mechanism requires simulating a full proxy and internal backend stack end to end, but that is exactly how every lab in the catalog is built. The provenance is uniform on purpose: the same honest label fits `idor-header-auth` and `insecure-ota-updates` as much as it fits the proxy lab. No lab claims a real system; no lab pretends to be mere tutorial filler.

**Excluded and why:** anything intrusion-framework mapping (wrong taxonomy for app-layer labs), "exploitation of outdated-SDK CVEs" that amounted only to version fingerprinting, and any "poisoning" that was really just a missing cache header. And nothing enters as a lab on the strength of a *high-confidence inference* — if the mechanism can't be built and the exploit can't be run against it, it isn't a lab. The lab is precisely where an inference becomes a demonstration.

### Design note — `host-header-proxy-bypass`

The failure here is not a single line; it's an architectural assumption ("I'm behind the proxy, therefore I'm safe"). The lab must make that assumption visible and fix it in **two layers**, because that is the real remediation:

- **Stack:** an nginx `proxy` container that routes to an internal backend based on the `Host` header with no allowlist (the anti-pattern); an internal backend container — a toy "admin panel" or mock identity service — that believes it is unreachable from the outside; and a `curl`-based exploit that sends a forged `Host` header straight at the backend's address and slips through.
- **The arc:** proxy trusts the header → the header is attacker-controlled → the internal backend is exposed → fix.
- **The fix is two-layered on purpose:** (1) the proxy validates `Host` against an explicit allowlist and rejects anything else; (2) the internal backend does *not* treat "arrived via the proxy" as authentication — it enforces its own access control. Showing only one layer teaches half the lesson.
- **Name it precisely** in `EXPLANATION.md`: `Host`-header routing/authorization bypass in a reverse proxy. It is a cousin of SSRF and classic `Host`-header injection but is neither; naming it exactly is part of demonstrating understanding.

---

## 5. Per-lab structure

Every lab is a self-contained directory. Adding a lab never requires touching another lab.

```
labs/<lab-name>/
├── README.md            # Class of bug, TL;DR, how to run, responsible-use note
├── SPEC.md              # Derived from this doc: what the lab must demonstrate + acceptance criteria
├── docker-compose.yml   # Spins up the vulnerable app (+ db if the lab needs state)
├── app/                 # The vulnerable service
├── exploit/             # The exploit: a runnable script + short notes on what it proves
├── EXPLANATION.md       # architecture → attack → impact → why-AI section → the minimal fix (as a diff) → hardened code
└── diagram.mmd          # Sequence/architecture diagram in Mermaid (text, versioned, renders on GitHub)
```

Notes:
- **Diagrams in Mermaid, not PNG** — text in the repo, renders on GitHub, diffable, no binary asset to maintain.
- **The fix as a diff:** `EXPLANATION.md` shows the vulnerable code and the fix as an inline diff, with prose explaining why that exact change closes the hole. Optionally, the fix lives as a single isolated, well-titled git commit so `git show` tells the same story.

### The "Why an AI-assisted implementation can produce this" section

Every `EXPLANATION.md` carries a canonical section with this exact heading (or, for labs where the failure is infrastructure/config rather than generated code, the heading **"Why this ships in practice"**). This section is what ties the repo's thesis to each individual lab instead of leaving it as a slogan in the header — it is the identity of the project, so it must stay sharp. Rules:

- **Describe a concrete implementation pattern, not an AI tendency.** Good: "an assistant can produce an endpoint that parses the requested identifier and authenticates the caller, while omitting the separate authorization decision of whether the caller owns the requested object." Bad: "AI usually generates IDOR."
- **Never claim frequency.** No "always," "usually," "agents tend to." Describe the *shape* of the mistake — why, when it happens, it happens this way — not how often. A mechanism is defensible; a statistic invites a fight the thesis doesn't need.
- **Anchor to the exact line.** Point at the specific place in this lab's code where the shortcut was taken.
- **Connect to the fix.** The reason the pattern gets omitted should illuminate why the fix is what it is. The two are the same coin: the fix reintroduces exactly the decision the generated code skipped.
- **Don't force it.** Where the bug is genuinely infra/config (e.g. `host-header-proxy-bypass`, `security-misconfig`), use "Why this ships in practice" and speak honestly about insecure defaults or copied-from-a-tutorial config. Forcing an AI narrative where it isn't real weakens the section in the labs where it is. A repo that knows when *not* to invoke its own thesis is more credible than one that stamps it everywhere.

The underlying pattern most of these share — worth stating once, in the repo README, as the observation the labs are instances of: **an assistant reliably implements what fails loudly when absent (the endpoint must parse, the caller must authenticate, or nothing works) and can omit what fails silently when absent (an authorization check, a server-side revalidation, an explicit output shape — the happy path looks identical with or without it).** That line, not "AI writes insecure code," is the repo's thesis in one sentence.

### Definition of done (a lab is complete when)

1. `docker compose up` brings the lab up with no manual steps.
2. Running the exploit against the running lab reliably demonstrates the vulnerability.
3. Applying the documented fix makes the same exploit fail — and this is verified, not asserted.
4. `EXPLANATION.md` walks the full arc, includes the canonical "Why an AI-assisted implementation can produce this" section (or its "Why this ships in practice" variant), and the fix is a minimal diff.
5. The README states the class, the run steps, and the responsible-use note.
6. Nothing in the lab references any real system.

---

## 6. Stack

Chosen so the labs mirror the apps the thesis is about, and so every lab is uniform enough for spec-driven scaffolding. The labs focus primarily on JavaScript/TypeScript applications because these technologies are widely used in modern web and mobile development and are heavily represented in AI-assisted workflows — the frontend/full-stack space where React, React Native, and Node dominate.

- **Backend (default):** Node + TypeScript (Fastify or Express). Kept intentionally small per lab.
- **Persistence (only when the lab needs state):** PostgreSQL.
- **Frontend (only when the lab needs one):** minimal React + Vite, or a single static page. The lab is usually about the backend; the frontend stays thin.
- **Exploit scripts:** Python (`requests`) or shell + `curl`, whichever reads more clearly for that bug. Optimize for a human reading the exploit, not for cleverness.
- **Orchestration:** Docker + Docker Compose, one stack per lab.
- **Diagrams:** Mermaid.

**Exception:** `insecure-ota-updates` is React Native / Expo plus a small mock update server, since the vulnerability lives in the OTA mechanism itself. It is still fully local — the mock update server stands in for the CDN.

---

## 7. Architecture

A monorepo of independent labs. There is no shared runtime, no central app, no cross-lab coupling. Shared conventions live in this document and in a small amount of tooling, not in shared code.

```
ai-appsec-labs/
├── PROJECT.md           # This file — the nucleus
├── README.md            # Landing page: thesis + lab index + how to run any lab
├── CONTRIBUTING.md      # How a new lab is added (mirrors §5 and the DoD)
├── LICENSE              # MIT
└── labs/
    ├── idor-header-auth/
    ├── client-trusted-values/
    ├── insecure-ota-updates/
    └── ...
```

Deliberately **not** built: a unified "playground" app with toggleable vulnerabilities, a levels/gamification system, or user accounts. That is a platform, it's the harder build by far, and it demonstrates web-app skills rather than security understanding. If it ever happens, it's a *later* phase that composes labs already built and understood — content first, platform second. The independent-labs structure is what keeps that door open without betting on it now.

---

## 8. Spec-driven workflow

This document is the nucleus. Everything downstream derives from it.

1. **`PROJECT.md` (this file)** — thesis, scope, principles, catalog, conventions. The source of truth.
2. **`labs/<lab>/SPEC.md`** — per lab, derived from here: exactly what this lab must demonstrate, the shape of the vulnerable app, the exploit's success condition, and the acceptance criteria from the Definition of Done.
3. **`labs/<lab>/PLAN.md`** — the implementation plan for that spec: files, endpoints, data model, the exploit, the fix diff, the diagram.
4. **Implementation** — build to the plan. A lab is not done until it meets its SPEC's acceptance criteria.

When generating a SPEC or PLAN, the assistant must inherit the Principles (§2) and the Definition of Done (§5). A lab that names a real system, or asserts a fix without verifying the exploit then fails, does not meet spec.

---

## 9. Build order

One lab at a time, finished end to end before the next begins. The temptation is to scaffold all twelve at once; resist it — an unfinished repo of stubs is worth less than one complete, presentable lab.

1. **`idor-header-auth`** — first. Strongest bug, one-line fix, the anchor for the launch post.
2. **`client-trusted-values`** — the business-logic differentiator.
3. **`insecure-ota-updates`** — a focused lab exploring OTA update integrity and replay considerations in Expo/React Native applications; the least commonly covered of the three.

After those three differentiators are complete, add Tier 2 and Tier 3 one at a time, in any order, as time allows. The launch post ships only once at least the first lab is complete and presentable — build first, publish second.