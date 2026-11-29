# Implementation Plan — iQuote Phase 0.4b
## Auth Cutover, Invitation Acceptance, Org Switching

**Base state**: Phase 0.4a complete. `OrganisationMembership` table exists and backfilled.
`User.activeOrganisationId` in place. 174 tests pass.

---

- [ ] 1. Add Tier 3 fallback to `getOrganisationId()` in `api/src/index.ts`.
      The current function at line ~552 has two tiers (activeOrganisationId, then
      organisation.findFirst by ownerId). Add a third tier that queries
      `OrganisationMembership` ordered by `role desc, joinedAt asc, id asc` and
      returns `membership.organisationId ?? null`. No existing callers change
      behaviour — Tier 3 is only reached when both higher tiers return null.
      Files: `api/src/index.ts`
      Verify: `cd api && npx vitest run` — all 174 tests still pass.

- [ ] 2. Add `GET /api/auth/memberships` endpoint in `api/src/index.ts`.
      Place it in the auth section (near the other `/api/auth/*` routes). Use the
      existing `requireAuth` + `getRequestUser` pattern. Query
      `prisma.organisationMembership.findMany` with `include: { organisation: { select:
      { id, name, businessType, logoUrl, status } } }` ordered by `role desc, joinedAt
      asc`. Return array of `{ organisationId, role, joinedAt, organisation }`.
      Files: `api/src/index.ts`
      Verify: `cd api && npx vitest run` — 174 tests pass (no regression).

- [ ] 3. Add `POST /api/auth/switch-org` endpoint in `api/src/index.ts`.
      Place it immediately after the memberships endpoint. Use `requireAuth` +
      `getRequestUser`. Validate `req.body.organisationId` is non-empty; look up
      `OrganisationMembership.findUnique({ where: { userId_organisationId: { userId,
      organisationId } } })`; return 403 if not found; then
      `prisma.user.update({ where: { id: userId }, data: { activeOrganisationId:
      organisationId } })`; return `{ ok: true, organisationId }`.
      Files: `api/src/index.ts`
      Verify: `cd api && npx vitest run` — 174 tests pass.

- [ ] 4. Add `GET /api/team/accept-invite` and `POST /api/team/accept-invite` endpoints
      in `api/src/index.ts`. Place them after the existing revoke endpoint (around line
      6724). Both are unauthenticated — no `requireAuth` middleware.

      GET validates the token, checks revokedAt/acceptedAt/expiresAt, and returns
      `{ email, role, organisation: { id, name, logoUrl }, expiresAt }`. Use
      `prisma.teamInvitation.findUnique({ where: { token }, include: { organisation:
      { select: { id, name, logoUrl } } } })`. Return 404/409/410 on bad states.

      POST accepts the invitation in a `prisma.$transaction`. Inside the transaction:
      look up `tx.user.findUnique({ where: { email: invitation.email } })`. If no user
      exists, validate `name` (required) and `password` (≥8 chars), hash with
      `bcrypt.hash(password, 10)`, create user with
      `role: 'USER', teamRole: invitation.role, activeOrganisationId:
      invitation.organisationId`. If user exists, set `activeOrganisationId` to
      `invitation.organisationId` only when it is currently null. Then
      `tx.organisationMembership.upsert` with `create: { userId, organisationId,
      role: invitation.role }` and `update: { role: invitation.role }`. Finally
      `tx.teamInvitation.update({ where: { token }, data: { acceptedAt: new Date() }
      })`. Return `{ ok: true }`. Throw typed errors for validation failures with a
      `status` property so the outer handler can read the right HTTP code.
      Files: `api/src/index.ts`
      Verify: `cd api && npx vitest run` — 174 tests pass (no regression).

- [ ] 5. Write API tests for the four new endpoints in
      `api/tests/phase-0.4b-auth-invite.test.ts`. Follow the pattern in
      `api/tests/tenant-isolation.test.ts`: import `{ app, prisma }` from
      `'../src/index.js'`, gate on `TEST_DB = Boolean(process.env.DATABASE_URL)`, use
      `supertest` + `bcryptjs`, clean up in `beforeAll`.

      Test cases to cover:
      - GET /api/auth/memberships: returns 401 without cookie; returns array for logged-in user.
      - POST /api/auth/switch-org: 400 on missing organisationId; 403 on non-member org;
        200 + activeOrganisationId updated for a valid member.
      - GET /api/team/accept-invite: 400 missing token; 404 unknown token; 410 expired;
        409 already accepted; 200 valid.
      - POST /api/team/accept-invite: 404 bad token; 410 expired; new-user path creates
        account + membership + marks acceptedAt; existing-user path adds membership +
        marks acceptedAt; 400 on missing name for new user; 400 on short password.
      Files: `api/tests/phase-0.4b-auth-invite.test.ts`
      Verify: `cd api && npx vitest run` — new test file passes (skipped when no
      DATABASE_URL, as per project convention); total test count increases.

- [ ] 6. Create `web/src/AcceptInvite.tsx`.
      On mount read `token` from `window.location.search` (no router library — App.tsx
      routes by `window.location.pathname` with manual matching, same pattern as
      `publicMatch` and `publicJobMatch` in App.tsx). Call
      `GET /api/team/accept-invite?token=<token>`. Show a centered card with:
      - Org name in a heading "You've been invited to join [OrgName]".
      - If `user` prop is truthy (passed from App.tsx): a single "Join [OrgName]"
        button that POSTs `{ token }` to `/api/team/accept-invite`, then sets
        `window.location.href = '/'` on success.
      - If no `user` prop: a form with Name and Password fields; submit POSTs
        `{ token, name, password }`, then `window.location.href = '/'` on success.
      - Error states: render a descriptive message for 404 (not found), 409 (already
        accepted — link to login), 410 (revoked or expired — link to contact support).
      Keep styles inline or in a minimal `AcceptInvite.css` — no Workspace.css
      dependencies. Export as default.
      Files: `web/src/AcceptInvite.tsx`, optionally `web/src/AcceptInvite.css`
      Verify: `cd web && npx tsc --noEmit` — exits 0, no type errors.

- [ ] 7. Wire `AcceptInvite` into `App.tsx`.
      Add `acceptInviteMatch` detection (match `/accept-invite` path) alongside the
      existing `publicMatch` / `publicJobMatch` checks near the top of `App()`. When
      matched, render `<AcceptInvite token={new URLSearchParams(window.location.search).get('token') ?? ''} user={user} />` — pass the already-loaded `user` state so the
      component can distinguish logged-in vs guest. Import `AcceptInvite` at the top of
      App.tsx. No auth gate is needed; AcceptInvite handles both cases internally.
      Files: `web/src/App.tsx`
      Verify: `cd web && npx tsc --noEmit` — exits 0.

- [ ] 8. Add org-switcher component inside `QuoteWorkspace.tsx`.
      In the `useEffect` that loads workspace data, also fetch
      `GET /api/auth/memberships` and store in `memberships` state
      (`useState<MembershipEntry[]>([])`). Add type
      `MembershipEntry = { organisationId: string; role: string; organisation: { id:
      string; name: string; status: string } }`.

      In the sidebar `sidebar-user-card` div (line ~1174), above the user name/email
      block, insert an `OrgSwitcher` inline component (or JSX block) that:
      - Renders nothing when `memberships.length <= 1`.
      - When `memberships.length > 1`, shows the current `business?.name` (or "Select
        org") with a small chevron-down SVG button.
      - Opens a dropdown `<ul>` listing each membership's `organisation.name`. Current
        org (matching `business?.id`) gets a checkmark. Clicking another org calls
        `POST /api/auth/switch-org` with `{ organisationId: m.organisationId }` then
        `window.location.reload()`.
      - Clicking outside closes the dropdown (use a `useEffect` with
        `document.addEventListener('click', handler)`).
      No animated transitions. Use an inline `<style>` block or a small dedicated CSS
      class added to `Workspace.css` for the dropdown positioning.
      Files: `web/src/QuoteWorkspace.tsx`, `web/src/Workspace.css`
      Verify: `cd web && npx tsc --noEmit` — exits 0.

- [ ] 9. Final full-suite verification.
      Run the full API test suite and both TypeScript compilers.
      Commands:
      - `cd api && npx vitest run` — all tests pass (≥175 with new test file).
      - `cd api && npx tsc --noEmit` — exits 0.
      - `cd web && npx tsc --noEmit` — exits 0.
