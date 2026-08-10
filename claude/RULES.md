# RULES.md

Behavioral rules for Claude Code in this repository.
These are not suggestions. When a rule conflicts with a convenient shortcut, the rule wins.

---

## 0. Read before anything else

Before any task — generating a spec, writing code, editing a file — read:

1. `claude/PROJECT.md` — thesis, principles, lab catalog, definition of done.
2. `claude/ARCHITECTURE.md` — stack, conventions, folder structure.
3. The lab's `SPEC.md` if one exists.

If any of these files is missing or incomplete for the task at hand, stop and say so. Do not proceed on assumptions.

---

## 1. No implementation without an approved SPEC.md

The workflow is always:

```
SPEC.md → PLAN.md → implementation
```

Never write application code, Dockerfiles, or exploit scripts before a `SPEC.md` exists for that lab and has been reviewed. If asked to implement directly, generate the SPEC first and wait.

---

## 2. Never invent what isn't in the spec

If the spec says the backend has two endpoints, the backend has two endpoints — not three because the third seemed useful. If the spec defines the vulnerable field as `uid`, the field is `uid` — not `userId` because that looked cleaner.

Every deviation from the spec is a question, not a decision. Stop and ask.

---

## 3. The vulnerability must be the exact mechanism — not a caricature

This is the most important rule for quality.

A caricature vulnerability is code that is obviously, cartoonishly broken — an `if false` check, a comment that says `// TODO: add auth`. Real vulnerabilities are code that works correctly for the happy path and fails precisely because of one missing decision.

The IDOR is not `if (true) { return anyUser }`. It is a real JWT validation that passes, followed by a real database query that uses the wrong identifier. The business logic bug is not a missing `if`. It is a server that trusts a field it should recompute.

When writing the vulnerable version: ask yourself — would a developer shipping this think the code was correct? If yes, it is realistic. If it reads as deliberately broken, rewrite it.

---

## 4. The exploit must actually work

Run the exploit against the running lab before marking the lab complete. "It should work" is not verification. The exploit script must produce observable evidence of the vulnerability — a response containing another user's data, a charge processed at zero, a forged token accepted.

Document that evidence in the lab's `EXPLANATION.md` as the exact output the exploit produces.

---

## 5. The fix must make the exploit fail — verified, not asserted

After applying the fix, run the same exploit. It must fail. Capture the failure response.

A fix is not complete until this is confirmed. Do not write "applying this fix closes the vulnerability" without having run the exploit against the patched version.

---

## 6. The fix is a minimal diff — not a rewrite

The fix changes the fewest lines necessary to close the vulnerability. It does not refactor, reorganize, rename, or improve anything beyond the specific failure point.

If closing the vulnerability cleanly requires touching more than five lines, that is worth flagging — it usually means the architecture of the vulnerable version needs adjustment.

---

## 7. EXPLANATION.md follows the exact format defined in PROJECT.md §5

The required sections, in order:
1. Architecture overview (what the system does, diagram reference)
2. The attack (how the exploit works, step by step)
3. Impact (what an attacker gains)
4. **"Why an AI-assisted implementation can produce this"** — or "Why this ships in practice" for infra/config labs. Follow the rules in PROJECT.md §5 exactly: concrete pattern, no frequency claims, anchored to the exact line, connected to the fix.
5. The fix as a minimal diff with prose explaining why that line was the failure point.
6. Hardened code snippet.

Do not add sections. Do not skip sections. Do not merge sections.

---

## 8. Nothing in the repo references a real system

No company names, no domain names, no IP addresses, no endpoints that match anything that exists. User data in the vulnerable app is fictional. Error messages are generic. If you find yourself writing something that could be mistaken for a real system, replace it.

---

## 9. One lab at a time

Do not scaffold multiple labs simultaneously. Finish one lab — all files, exploit verified, fix verified, EXPLANATION.md complete — before starting the next. Partial labs are not progress.

---

## 10. When uncertain, stop and ask

If the spec is ambiguous, ask. If two implementations would both satisfy the spec but behave differently under the exploit, ask. If a dependency isn't in ARCHITECTURE.md and you think you need it, ask.

Guessing and proceeding creates debt that is harder to fix than the original question.