# Implementation Plan — iQuote Market Wiring Fixes

Worktree: `c:\Amalgamate\Projects\Trends CORE Apps\iQuote`  
Build: `cd web && npm run build` (`tsc -b && vite build`)  
Type-check only: `cd web && npx tsc -b --noEmit`

> **Note on FIX 6 — MarketHome.tsx deletion:** The task states MarketHome is "not imported anywhere", but exploration shows it is actively imported and rendered by `MarketingSite.tsx` (line 6 import, line 300 render). Deleting the file without removing those references would break the TypeScript build. The plan therefore removes the import and render usage from `MarketingSite.tsx` **before** deleting the file, so the build stays green at every step.

---

- [ ] 1. Fix `displayName` derivation bug in `MarketplaceCategoryPage.tsx`
      **What:** Line 79 computes `displayName` from `rawCategory`, which is never defined — only `rawSlug` is. Replace the broken `displayName` block with the spec's SLUG_MAP-aware version. The SLUG_MAP itself (lines 21–38) and `category` derivation (line 40) are already correct from a previous partial fix; only the `displayName` block needs replacement.
      
      **Exact change:** Replace lines 79–83 (the `const displayName = rawCategory...` block):
      ```typescript
      // OLD (broken — rawCategory is undefined)
      const displayName = rawCategory
        .split('-')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')

      // NEW
      const displayName = Object.entries(SLUG_MAP).find(([, v]) => v === category)?.[0]
        ?.replace(/-/g, ' ')
        .replace(/\b\w/g, c => c.toUpperCase())
        ?? category
      ```
      
      **Files:** `web/src/MarketplaceCategoryPage.tsx`  
      **Verify:** `cd web && npx tsc -b --noEmit` — zero TypeScript errors (previously this file had a compile error on `rawCategory`).

---

- [ ] 2. Fix supplier profile links in `BookshopLanding.tsx`
      **What:** Inspect every `href` referencing supplier profiles. In `BookshopLanding.tsx` the "View profile" links already use `/suppliers/` (e.g. `href={'/suppliers/' + s.orgId}`) — these are correct. No change needed here.
      
      **Verification of correctness:** Line 97 in `BookshopLanding.tsx` reads `href={'/suppliers/' + s.orgId}`. This matches the `App.tsx` route `/suppliers/:orgId`. No edit required.
      
      **Files:** No edit needed in `BookshopLanding.tsx`.  
      **Note:** `MarketplaceHome.tsx` line 403 already uses `/suppliers/`. `MarketplaceCategoryPage.tsx` line 131 already uses `/suppliers/`. Both are correct. This fix is a no-op — the links are already right.  
      **Verify:** `cd web && npx tsc -b --noEmit` — passes clean.

---

- [ ] 3. Create `AcceptInvite.tsx`
      **What:** Create the file at `web/src/AcceptInvite.tsx` with the exact content specified in the task. This component: reads `?token=` from the URL, GETs `/api/team/accept-invite?token=…` to load invite details, then POSTs to `/api/team/accept-invite` on submit, and redirects to `/` on success.
      
      **Files:** `web/src/AcceptInvite.tsx` (create new)  
      **Verify:** `cd web && npx tsc -b --noEmit` — no errors on the new file.

---

- [ ] 4. Wire `AcceptInvite` into `App.tsx`
      **What:** Three changes to `web/src/App.tsx`:
      
      1. **Add import** after the existing `SupplierPublicProfile` import (currently line 12):
         ```typescript
         import AcceptInvite from './AcceptInvite'
         ```
      
      2. **Add route match** after `publicJobMatch` (currently line 28), alongside the other public route detections:
         ```typescript
         const acceptInviteMatch = pathname === '/accept-invite'
         ```
      
      3. **Add render** in the always-public block, just before `if (mpBooklistRequest)` (currently line 94):
         ```typescript
         if (acceptInviteMatch) return <AcceptInvite />
         ```
      
      **Files:** `web/src/App.tsx`  
      **Verify:** `cd web && npx tsc -b --noEmit` — no errors; navigating to `/accept-invite` in the browser renders the AcceptInvite component.

---

- [ ] 5. Sign-in links route to `/business?screen=login`
      **What:** Two files need changes.
      
      **5a — `MarketplaceHome.tsx`:** The nav has two Sign in paths:
      
      - Desktop nav (line 209): `<a href="/business" className="mh-nav-signin">Sign in</a>`  
        → change `href` to `"/business?screen=login"`
      
      - Mobile menu array (line 228): `'Sign in|/business'` inside the `.map()` array literal  
        → change to `'Sign in|/business?screen=login'`
      
      The footer also has `<a href="/business">Sign in</a>` (line 461) — change that `href` to `"/business?screen=login"` as well.
      
      **5b — `MarketingSite.tsx`:** The `screen` state initializer (line 111) currently ignores URL params. Replace it with the URL-param-aware version:
      
      ```typescript
      // OLD (line 111)
      const [screen, setScreen] = useState<'landing' | 'signup' | 'login' | 'market'>(() => initialScreen ?? (window.location.pathname === '/market' ? 'market' : 'landing'))
      
      // NEW — insert two lines before useState, then update useState
      const initialScreenFromUrl = new URLSearchParams(window.location.search).get('screen')
      const [screen, setScreen] = useState<'landing' | 'signup' | 'login' | 'market'>(
        (initialScreenFromUrl === 'login' ? 'login' : (initialScreen ?? (window.location.pathname === '/market' ? 'market' : 'landing'))) as 'landing' | 'signup' | 'login' | 'market'
      )
      ```
      
      Note: the existing initializer also handles the `/market` path check — preserve that so the `screen === 'market'` branch still works.
      
      **Files:** `web/src/MarketplaceHome.tsx`, `web/src/MarketingSite.tsx`  
      **Verify:** `cd web && npx tsc -b --noEmit` — no errors. Manually visit `/business?screen=login` and confirm the login form appears directly instead of the landing page.

---

- [ ] 6. Remove dead `MarketHome.tsx` (with safe prerequisite cleanup)
      **What:** `MarketHome.tsx` is imported by `MarketingSite.tsx` and rendered on `screen === 'market'` when `?legacy` is absent. The task asks to delete it. To keep the build green, first remove the reference from `MarketingSite.tsx`, then delete the file and its CSS.
      
      **Step A — patch `MarketingSite.tsx`:**
      
      Remove the import on line 6:
      ```typescript
      // DELETE this line:
      import MarketHome from './MarketHome'
      ```
      
      Replace the `screen === 'market'` render block (lines 299–302) so it no longer references `MarketHome`:
      ```typescript
      // OLD
      if (screen === 'market') {
        if (new URLSearchParams(window.location.search).has('legacy')) return <MarketLanding />
        return <MarketHome onSignIn={() => { setScreen('login'); setError('') }} onListBusiness={startSignup} />
      }
      
      // NEW — legacy page only; ?legacy not present redirects to marketplace
      if (screen === 'market') {
        if (new URLSearchParams(window.location.search).has('legacy')) return <MarketLanding />
        window.location.replace('/marketplace')
        return null
      }
      ```
      
      **Step B — delete the files:**  
      Delete `web/src/MarketHome.tsx` and `web/src/MarketHome.css`.
      
      **Files:**  
      - `web/src/MarketingSite.tsx` (modify — remove import, replace `screen === 'market'` block)  
      - `web/src/MarketHome.tsx` (delete)  
      - `web/src/MarketHome.css` (delete)
      
      **Verify:** `cd web && npm run build` — full TypeScript compile + Vite build succeeds with no errors about missing modules.

---

- [ ] 7. Connect sourcing panel to real enquiry (MarketplaceHome + BooklistEnquiryForm)
      **What:** Two files need changes.
      
      **7a — `MarketplaceHome.tsx`:** Replace `handleStartSourcing` (lines 148–152):
      
      ```typescript
      // OLD
      const handleStartSourcing = () => {
        if (!inputText.trim() && !selectedFile) { textareaRef.current?.focus(); return }
        setSourcingState('searching')
        setTimeout(() => setSourcingState('result'), 2000)
      }
      
      // NEW
      const handleStartSourcing = () => {
        if (!inputText.trim() && !selectedFile) {
          textareaRef.current?.focus()
          return
        }
        if (selectedFile) {
          setSourcingState('searching')
          setTimeout(() => setSourcingState('result'), 2000)
          return
        }
        const params = new URLSearchParams({ description: inputText.trim() })
        window.location.href = '/marketplace/bookshops/request?' + params.toString()
      }
      ```
      
      **7b — `BooklistEnquiryForm.tsx`:** The `instructions` state is initialised to `''` (line 67). Change it to pre-populate from the URL:
      
      Insert this line just before the `const [parentName, ...` state declarations (after `const preselectedShop = params.get('shop') ?? ''` on line 55):
      ```typescript
      const descFromUrl = params.get('description') ?? ''
      ```
      
      Then change the `instructions` state initialiser from:
      ```typescript
      const [instructions, setInstructions] = useState('')
      ```
      to:
      ```typescript
      const [instructions, setInstructions] = useState(descFromUrl)
      ```
      
      Note: `params` is already declared at line 54 (`const params = new URLSearchParams(window.location.search)`), so `descFromUrl` can read from it directly — no new `URLSearchParams` call needed.
      
      **Files:** `web/src/MarketplaceHome.tsx`, `web/src/BooklistEnquiryForm.tsx`  
      **Verify:** `cd web && npx tsc -b --noEmit` — no errors. Test flow: type text in the sourcing panel on `/marketplace`, click "Start sourcing →", confirm browser navigates to `/marketplace/bookshops/request?description=<your+text>`, and confirm the instructions textarea on that page is pre-filled with the text.

---

## Summary of files touched

| File | Action |
|------|--------|
| `web/src/MarketplaceCategoryPage.tsx` | Fix `displayName` derivation (FIX 1) |
| `web/src/AcceptInvite.tsx` | Create new (FIX 3) |
| `web/src/App.tsx` | Add import + route + render (FIX 4) |
| `web/src/MarketplaceHome.tsx` | Sign-in link URLs (FIX 5a) + `handleStartSourcing` (FIX 7a) |
| `web/src/MarketingSite.tsx` | URL-aware screen init (FIX 5b) + remove MarketHome ref (FIX 6) |
| `web/src/MarketHome.tsx` | Delete (FIX 6) |
| `web/src/MarketHome.css` | Delete (FIX 6) |
| `web/src/BooklistEnquiryForm.tsx` | Pre-fill instructions from URL param (FIX 7b) |
| `web/src/BookshopLanding.tsx` | No change — links already correct (FIX 2) |

## Dependency order

Items 3 → 4 (AcceptInvite must exist before App.tsx imports it).  
Item 6 Step A must complete before Step B (remove import before deleting file).  
All other items are independent of each other.
