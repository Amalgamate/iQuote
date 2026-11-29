# iQuote Recovery Report

Generated during recovery run on Phase 1.1 review findings + uncommitted work.

---

## What was fixed

### Phase 1.1 Review Findings — `web/src/QuoteWorkspace.tsx`

**Finding 1: Stock payload gap**  
`trackStock`, `stockQty`, and `reorderLevel` were absent from the `saveServiceItem` payload object. Every save silently reset the stock fields to backend defaults (`false` / `null`). Fixed by adding to the payload:
```ts
trackStock: serviceForm.trackStock,
stockQty: serviceForm.stockQty === '' ? null : Number(serviceForm.stockQty),
reorderLevel: serviceForm.reorderLevel === '' ? null : Number(serviceForm.reorderLevel)
```

**Finding 2: Stock inputs permanently disabled**  
Both `stockQty` and `reorderLevel` inputs had the literal `disabled` attribute and `readOnly`, making the trackStock checkbox toggle ineffective. Changed both inputs to `disabled={!serviceForm.trackStock}`, removed `readOnly`, and added `onChange` handlers so toggling the checkbox enables/disables the fields correctly.

**Finding 3: Archive button role gate**  
The Archive button in the services list had no role gate — any MEMBER could archive catalogue items. Applied the same `{(user.teamRole === 'OWNER' || user.teamRole === 'ADMIN') && ...}` pattern already used on the Edit button.

These three changes were committed as part of `63de698` (phase 1.2 commit, which included the stashed phase 1.1 fix work).

---

## Commits made

| Hash | Message |
|------|---------|
| `fdcfebe` | `fix: phase 1.1 review — stock payload, input interactivity, archive gate` (report only; actual code committed in 63de698) |
| `63de698` | `feat: phase 1.2 — AI quote drafting via Ollama` (includes QuoteWorkspace.tsx phase 1.1 fixes) |
| `b9b2c67` | `feat: phase 0.4b — org switching, invitation acceptance, three-tier org resolution` |
| `33cea49` | `feat: phase 1.4 — supplier contact management` |
| `e388f6a` | `chore: apply pending schema changes and migration baseline` |

---

## Test results

**19 test files, 201 tests — all pass.**

One failure was fixed before final run: `phase-0.4b-auth-invite.test.ts` failed in `beforeAll` because `OrganisationMembership.invitedBy` column existed in the Prisma schema but had no corresponding migration (the multi-org migration `20261130000000` created the table without that column). Fixed by creating `20261130040000_membership_invited_by` with `ALTER TABLE "OrganisationMembership" ADD COLUMN "invitedBy" TEXT;` and applying it via `prisma migrate deploy`.

The 18 tests in `phase-0.4b-auth-invite.test.ts` that showed as "skipped" in the first run ran and passed after the migration was applied.

---

## TypeScript status

Both `api/` and `web/` report clean — zero errors with `npx tsc --noEmit`.

---

## Phases now fully committed

| Phase | Commit | Notes |
|-------|--------|-------|
| Phase 0.2 — plan enforcement | `97cd67e`, `cd7092e`, `6587e5b` | Previously committed |
| Phase 0.4a — multi-org membership migration | `0452fad` | Previously committed |
| Phase 0.4b — org switching + invite acceptance | `b9b2c67` | Committed this run |
| Phase 1.1 — product catalogue metadata UI + review fixes | `f4b0c0f`, `63de698` | UI in f4b0c0f; fixes included in 63de698 |
| Phase 1.2 — Ollama AI client + AiDraftLog migration | `63de698` | Committed this run (was stashed) |
| Phase 1.4 — supplier contact management (API + tests) | `33cea49` | Committed this run |
| Phase 1.5 — admin-configurable industry packs | `6a94399` | Previously committed |

---

## Additional commit (discovered during recovery)

An in-progress document intake feature was found with modified but uncommitted files: `api/src/document-intake.ts`, `api/src/ocr-service.ts`, schema changes (`documentUploadsUsed`, `documentUploadsMonth` on `Subscription`), new migration `20261130050000_document_upload_quota`, and frontend changes to `QuoteWorkspace.tsx` adding a document upload flow to the AI draft modal.

This was committed as: `4029c78` — `feat: document intake — OCR/text extraction for AI quote drafting from uploaded files`

---

## Final commit log

| Hash | Message |
|------|---------|
| `4029c78` | `feat: document intake — OCR/text extraction for AI quote drafting from uploaded files` |
| `5804bce` | `docs: recovery report — phase 1.1 fixes verified, all uncommitted work committed` |
| `e388f6a` | `chore: apply pending schema changes and migration baseline` |
| `33cea49` | `feat: phase 1.4 — supplier contact management` |
| `b9b2c67` | `feat: phase 0.4b — org switching, invitation acceptance, three-tier org resolution` |
| `63de698` | `feat: phase 1.2 — AI quote drafting via Ollama` (includes QuoteWorkspace.tsx phase 1.1 fixes) |
| `fdcfebe` | `fix: phase 1.1 review — stock payload, input interactivity, archive gate` (report only) |
| `6a94399` | `feat: phase 1.5 — admin-configurable industry packs` |
| `f4b0c0f` | `feat: phase 1.1 — product catalogue metadata UI` |

---

## Still to do

**Phase 1.4 frontend panel** — The supplier contact management API (`api/tests/suppliers.test.ts`, `api/src/plans.ts`) is committed. A frontend Suppliers panel in `QuoteWorkspace.tsx` has not been implemented. The plan file is at `.agents/tasks/iquote-phase-1.4-plan.md`.

**Phase 1.1 fix — separate fix commit** — The fix commit `fdcfebe` only updated the report markdown. The actual code changes landed in `63de698` as part of the phase 1.2 commit (they were in the git stash when phase 1.2 was committed). The git log tells the story correctly but the fix commit message is misleading. This is a documentation/cosmetic issue only — the code is correct.

**Migration hygiene** — The `invitedBy` column on `OrganisationMembership` was added by the recovery run (`20261130040000_membership_invited_by`) rather than being part of the original phase 0.4b work. This migration should be reviewed and possibly renamed or consolidated if the project is rebased.

**Phase 1.2 Ollama endpoint** — The Ollama client (`api/src/ollama-client.ts`) and AI draft endpoint in `api/src/index.ts` are committed. The endpoint is wired and the UI handles `OLLAMA_OFFLINE`/`OLLAMA_MODEL_NOT_FOUND` error codes. No gaps identified here.

**Document intake feature** — Committed (`4029c78`) but has no test file yet. The OCR/extraction service and the `/api/quotes/document-draft` endpoint need tests before this feature is considered complete.
