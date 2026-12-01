# iQuote Market homepage redesign (frontend prototype)

Status: visual prototype for review. No backend, schema, OCR, AI or migration changes.

## Where it lives
- Route: `/market` (screen `market` in `web/src/MarketingSite.tsx`).
- New: `web/src/MarketHome.tsx`, `web/src/MarketHome.css` (all rules scoped under `.mh`, no global CSS changes).
- Changed: `web/src/MarketingSite.tsx` (import + render swap, about 6 lines).
- Previous page kept: open `/market?legacy=1` to see the old concept page (`MarketLanding`). Delete it once the redesign is approved.

## Design decisions
- One idea above the fold: a large sourcing panel (text, Upload document, Add photo, Paste list, Start sourcing) under the headline "Tell us what you need. We'll find who can supply it."
- Forest green (#176b4b / #0f4a34) on warm white, hairline borders, one soft shadow, 8-14px radii, no gradients, no emoji, no animation beyond hover.
- Inline SVG line icons (no new dependency). Fonts: Inter/DM Sans/Manrope as already used by the app.
- Sections: header (search + nav), hero, 3-step strip, 10 categories, supplier discovery, "From a document to a decision", buyer/supplier entry, footer, "Ask iQuote" assistant.

## Interactions (all in the browser only)
- Text box accepts input; example prompts fill it; categories set a category chip and focus the box.
- Upload document / Add photo open file pickers and list names and sizes (max 6 files, 25 MB each). Files are never uploaded.
- Paste list reads the clipboard (falls back to a hint if the browser blocks it).
- Start sourcing shows a "Preview only: nothing was sent" message.
- Header search filters the sample suppliers.
- Ask iQuote opens/closes (button, X, Esc), shows example prompts and a scripted reply that says it is a demonstration, and can copy the visitor's message into the sourcing box.

## Reused
- Brand colours and font variables from `index.css`; existing `/market` route, `startSignup` and the login screen via two callbacks (Sign in, List your business).

## Demonstration data
- 8 sample suppliers (`SAMPLE_SUPPLIERS`) labelled "Sample" with a banner stating they are not real or verified. No verification badge is shown because no data supports it.
- Item schedule and quotation bars in "From a document to a decision" are illustrations, labelled as such.

## Not connected (needs backend, intentionally not built)
- Public supplier directory API (names, logos, locations, verification) and supplier profile pages.
- Sourcing request intake: guest requests, file upload and storage, OCR / BOQ parsing into an item schedule, voice input.
- RFQ distribution to suppliers, supplier quotation capture and comparison.
- Real "Ask iQuote" assistant.
- Category-specific sourcing workflows.
- Site-wide search across products and services.

## Checks done
- Typecheck (strict, noUnusedLocals) and Vite production build of the component in an isolated copy: pass. Not yet run inside the full web project; run `npm run build` in `web`.
- Rendered at 1440, 820 and 390 px in Chromium: no horizontal overflow, no console errors; upload, example, category, search and assistant interactions tested.
- Not tested: real devices, Safari/Firefox, screen readers, Lighthouse.
