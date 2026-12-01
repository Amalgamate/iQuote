# iQuote Market Homepage Redesign

The implementation rewrites the public homepage from a plain supplier directory into a sourcing-first landing page. All eight structural sections from the spec are present and correctly sequenced. The sourcing panel is the dominant visual element, demo supplier data is clearly labelled, and the floating assistant runs entirely client-side. 

**Watch for:** Inter font is injected client-side after first paint, which causes a brief fallback-font flash on marketing pages — not blocking, but worth moving to a static `<link>` before production. The file attachment indicator uses a 📎 emoji inline in JSX; the no-emoji rule applies only to the category grid, so this is out of scope but worth noting for consistency.

**Verdict**: APPROVED

---

## High-level view

Every required section (A–H plus the FAB) renders in the correct order. The sourcing panel correctly cycles through `idle → searching → result` states and all three toolbar actions (upload document, add photo, paste list) are wired to their respective hidden `<input type="file">` refs or the textarea focus path. The example prompt buttons set `inputText` and focus the textarea as expected.

The API fetch uses a cancellation flag to prevent state updates after unmount, falls back to `DEMO_SUPPLIERS` when the response array is empty, and shows the section-level "Example only" notice and per-card `[Demo]` badges consistently. Demo supplier `verified` fields are explicitly `false`, so the `mh-verified-badge` path will never fire for them.

All ten category entries use inline SVG icons — no emoji characters appear in the category grid. The `.mh-` CSS prefix is used throughout the new ruleset and does not collide with existing `.mp-*` rules.

The assistant panel opens/closes with `assistantOpen`, seeds two initial agent messages on first open, routes keyword matches through `getAssistantReply`, and never calls any external API.

The spec lists eight required `useState` hooks. The implementation declares nine: `inputText`, `selectedFile`, `sourcingState`, `assistantOpen`, `assistantMessages`, `assistantInput`, `mobileMenuOpen`, `suppliers`, plus `suppliersLoaded` and `navSearchQuery`. All eight required hooks are present; the extra two are additive.

---

<details>
<summary>Issues (1)</summary>

1. **Inter font flash** — Inter is injected via JS after first paint, causing a brief fallback-font flash. Move the Google Fonts `<link>` to `index.html` before shipping to production.

</details>

---

<details>
<summary>Details</summary>

## Sourcing panel state machine

The panel renders three states from `sourcingState: 'idle' | 'searching' | 'result'`. The `Start sourcing` button guards against empty input: it focuses the textarea and returns early if `inputText.trim()` is empty, so the spinner cannot be triggered without content. The `searching → result` transition is a fixed 2-second `setTimeout` with no API call behind it, which matches the spec's frontend-only intent.

## Demo supplier labelling

`DEMO_SUPPLIERS` entries carry `[Demo]` in their display names, `'Example only — not a real listing.'` as descriptions, and `verified: false`. The section-level header appends a `.mh-demo-badge` reading "Example only" when `isDemo` is true. A prose notice appears above the grid: "No suppliers have joined yet. The cards below are examples only — not real businesses." The `mh-verified-badge` only renders when `s.verified === true`, so demo cards never receive a verification badge. This satisfies the spec's requirement that demo suppliers are never presented as real verified businesses.

## Mobile responsiveness

The CSS includes breakpoints at `max-width: 480px` (assistant panel full-width), `min-width: 480px` (category grid 3-col, supplier grid 2-col), `min-width: 640px` (process strip 3-col, CTA grid 2-col, how-steps 4-col, footer row), and `min-width: 768px` (nav links and search visible, category grid 5-col). The hero headline reduces from `3rem` to `2rem` at `max-width: 640px`. The hamburger button hides above 768px and shows below it. Mobile menu includes a search field and all nav links. This covers both the 768px and 480px breakpoints the spec requires.

## Section F: how-it-works step count

The spec requires four steps. The implementation renders exactly four, and the `.mh-how-steps` grid uses `repeat(4, 1fr)` at ≥640px with a decorative connector line.

## Font loading

Inter is injected via a `<link>` appended to `<head>` on first mount, guarded by a `data-mh-font` attribute. Because it arrives after the initial render, there is a brief flash of the `DM Sans` or system fallback font on first load. Moving the import to a static `<link>` in `index.html` eliminates this. Not a blocking issue for the current frontend-only pass.

## Assistant: no API calls confirmed

`getAssistantReply` is a pure keyword-matching function. No `fetch`, `axios`, or XHR calls appear anywhere in the assistant path.


</details>

---

<details>
<summary>File map</summary>

- `web/src/MarketplaceHome.tsx` — Full homepage component: all eight sections A–H, floating assistant FAB and panel, all state hooks and event handlers, demo supplier data, category definitions with SVG icons, example prompts.
- `web/src/Marketplace.css` — Existing marketplace styles retained unchanged, new `.mh-*` ruleset appended with scoped design tokens, all section styles, responsive breakpoints, and assistant panel layout.

</details>
