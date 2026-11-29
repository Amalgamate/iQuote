# Phase 1.2 — AI quote drafting via Ollama

- Added a fetch-based Ollama `/api/chat` tool-call client with timeout and offline/model errors.
- Added authenticated `POST /api/quotes/ai-draft` with Growth/Team entitlement gating.
- Added a 2,000-character request limit and a transactional 100-attempt monthly workspace cap.
- Draft context includes only the caller's active service catalogue and optional workspace customer.
- Every model proposal passes through the existing `validateProposal()` before it is returned.
- Catalogue prices are accepted only for an exact matching catalogue item; unsupported prices remain flagged.
- Added `AiDraftLog` schema, migration, token count, raw response, validation result, and retention via cascade.
- Added quote editor AI Draft dialog, price-needed warnings, upgrade route, loading state, and apply action.
- API/web type checks pass; Prisma schema validation and client generation pass.
- Local migration could not run because PostgreSQL at localhost:5432 is stopped/inaccessible; Ollama is not installed; 174 API tests passed, two existing database-backed suites failed on unmigrated Phase 0.4b/1.1 columns, and 24 tests were skipped.
