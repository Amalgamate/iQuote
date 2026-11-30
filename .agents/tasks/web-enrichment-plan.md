# iQuote Web Content Enrichment — Implementation Plan

**Root:** `c:\Amalgamate\Projects\Trends CORE Apps\iQuote`
**Build:** `cd web && npm run build` (runs `tsc -b && vite build`)
**Lint:** `cd web && npm run lint`
**Dev verify:** `cd web && npm run dev` then inspect in browser

---

## Files touched

| File | Fixes |
|------|-------|
| `web/src/MarketingSite.tsx` | 1, 2, 3, 5, 6, 9, 10, 13 |
| `web/src/MarketingSite.css` | 6, 10 |
| `web/src/PublicProjectDetails.tsx` | 11 |
| `web/src/Workspace.css` | 11, 12 |
| `web/src/PublicQuote.tsx` | 12 |
| `web/index.html` | 4 |
| `web/public/offline.html` | 7 |
| `web/public/manifest.webmanifest` | 8 |

---

## Fix-by-fix edit instructions

### FIX 1 — Remove all marketplace "coming soon" / "concept preview" language

There are **two sets** of changes: (A) the landing-page `site-market` section inside the main `MarketingSite` component, and (B) the separate `MarketLanding` function at the bottom of the same file.

---

#### 1A — Landing page `site-market` section (`MarketingSite.tsx`)

**1A-i  Nav badge** — inside `<nav className="site-nav">`, the Market link reads:
```
<a href="/market">Market <span className="market-nav-badge">Preview</span></a>
```
Replace with:
```tsx
<a href="/market">Marketplace</a>
```
(Remove the entire `<span className="market-nav-badge">Preview</span>` and the word before it; keep only "Marketplace".)

**1A-ii  Market section body copy** — inside `<div className="market-heading">`, the `<p className="market-intro-copy">` reads:
```
iQuote Market is our next product direction: customers post what they need, and relevant businesses can be invited to send a proposal. Explore the idea behind iQuote Market, see how customers and providers could work together, and learn how vendor participation is planned.
```
Replace with:
```
iQuote Market is live. Buyers post structured requests with line items, budget and deadline. Verified suppliers receive private invitations and submit proposals. The winning bid moves straight into your workspace as a quote.
```

**1A-iii  Direction chip** — inside `<aside className="market-side-note">`, this element reads:
```
<div className="market-direction-chip"><span>↗</span> PLANNED PRODUCT DIRECTION</div>
```
Replace with:
```tsx
<div className="market-direction-chip"><span>↗</span> LIVE MARKETPLACE</div>
```

**1A-iv  Status note** — inside `<aside className="market-side-note">`, the `<p className="market-status-note">` reads:
```
<p className="market-status-note"><span /> Market is a concept preview. It is not available for customer or provider sign-up yet.</p>
```
Replace with:
```tsx
<p className="market-status-note"><span /> iQuote Market is live. Sign up to post a request as a buyer or list your services as a verified supplier.</p>
```

**1A-v  Explore link** — immediately after the `market-status-note` paragraph, reads:
```
<a className="market-explore-link" href="/market">Explore Market and how to join <span>↗</span></a>
```
Replace with:
```tsx
<a className="market-explore-link" href="/market">Open iQuote Market <span>↗</span></a>
```

**1A-vi  Demo window bar** — inside `<article className="market-request-window">`, the `market-window-bar` span reads:
```
<span>iQuote Market <b>CONCEPT PREVIEW</b></span>
```
Replace with:
```tsx
<span>iQuote Market <b>LIVE</b></span>
```

**1A-vii  Request footer** — the `market-request-footer` div reads:
```
<div className="market-request-footer"><span>Illustrative flow · not a live request</span><button type="button" disabled>Preview opportunity <span>↗</span></button></div>
```
Replace with:
```tsx
<div className="market-request-footer"><span>Example request · sign up to post or respond</span><button type="button" onClick={() => startSignup()}>Join the marketplace <span>↗</span></button></div>
```
Note: `startSignup` is in scope here because this JSX is inside the main `MarketingSite` component function.

---

#### 1B — `MarketLanding` function (`MarketingSite.tsx`)

**1B-i  Header badge** — in the `MarketLanding` header, `site-header-actions` reads:
```
<div className="site-header-actions"><span className="market-preview-label">Concept preview</span><a className="site-cta site-cta-small" href="#vendor-steps">Vendor guide <span>↓</span></a></div>
```
Replace with (remove the `market-preview-label` span):
```tsx
<div className="site-header-actions"><a className="site-cta site-cta-small" href="#vendor-steps">Vendor guide <span>↓</span></a></div>
```

**1B-ii  Hero kicker** — `<p className="site-kicker">` reads:
```
<span className="kicker-rule" /> IQUOTE MARKET · PRODUCT PREVIEW
```
Replace with:
```tsx
<span className="kicker-rule" /> IQUOTE MARKET · LIVE NOW
```

**1B-iii  Hero body copy** — the `<p>` after `<h1>` reads:
```
Market is being designed to help customers describe a real need and connect with relevant businesses. Providers can learn about opportunities, send a proposal, and continue in their iQuote workspace.
```
Replace with:
```
iQuote Market connects buyers who need work done with verified suppliers who can deliver. Post a request with your requirements, receive private proposals, and award the best bid — all in one workspace.
```

**1B-iv  Hero note** — the `market-page-note` div reads:
```
<div className="market-page-note"><span /> Market is not open for customer requests or vendor applications yet.</div>
```
Replace with:
```tsx
<div className="market-page-note"><span /> Create a free iQuote account to access Market as a buyer or supplier.</div>
```

**1B-v  Opportunity board kicker** — inside `.market-board-heading`, reads:
```
<p className="site-kicker">A SAMPLE MARKET FEED</p>
```
Replace with:
```tsx
<p className="site-kicker">SAMPLE OPPORTUNITIES</p>
```

**1B-vi  Feed status badge** — the `market-feed-status` div reads:
```
<div className="market-feed-status"><span /> SAMPLE DATA ONLY<br /><small>No live buyer requests</small></div>
```
Replace with:
```tsx
<div className="market-feed-status"><span /> EXAMPLE REQUESTS<br /><small>Sign up to see live opportunities</small></div>
```

**1B-vii  Vendor callout chip** — inside `.market-vendor-callout`, the direction chip reads:
```
<span className="market-direction-chip"><span>iQ</span> PILOT ACCESS IS PLANNED</span>
```
Replace with:
```tsx
<span className="market-direction-chip"><span>iQ</span> JOIN AS A SUPPLIER</span>
```

**1B-viii  Vendor callout heading and body** — inside `.market-vendor-callout > div`, reads:
```
<h3>Vendor applications are not open yet.</h3>
<p>We're validating the first categories and invite model. No application is submitted from this preview; the steps above show the direction under consideration.</p>
```
Replace with:
```tsx
<h3>Create your supplier profile today.</h3>
<p>Add your service categories and coverage area, and start receiving invitations to submit proposals. Sign up for a free iQuote account to get started.</p>
```

**1B-ix  Vendor callout CTA link** — the `market-back-link` anchor reads:
```
<a className="market-back-link" href="/">Back to iQuote <span>↗</span></a>
```
Replace with (link to iQuote signup, opens landing):
```tsx
<a className="market-back-link" href="/">Create a supplier account <span>↗</span></a>
```

**1B-x  Footer tagline** — the footer `<span>` reads:
```
<span>iQuote Market · Concept preview</span>
```
Replace with:
```tsx
<span>iQuote Market</span>
```

**Verify:** `cd web && npm run build` — no TypeScript errors. Load `http://localhost:5173` and `/market` in dev mode; confirm no "Preview", "concept", "planned", or "not open" strings appear.

---

### FIX 2 — Fix M-Pesa copy in Africa section

**File:** `web/src/MarketingSite.tsx`

**Location:** `<section className="site-africa">` → `<div className="africa-payments">`

**Current:**
```tsx
<div className="africa-payments">
  <span className="africa-payments-icon" aria-hidden="true">↗</span>
  <div><strong>Mobile money integrations in progress</strong><p>We're working to connect MTN MoMo, Airtel Money, and more providers, market by market.</p><div className="africa-provider-list"><span>MTN MoMo</span><span>Airtel Money</span><span>More networks</span></div></div>
</div>
```

**Replace with:**
```tsx
<div className="africa-payments">
  <span className="africa-payments-icon" aria-hidden="true">↗</span>
  <div><strong>M-Pesa customer collection is live for Kenyan businesses on the Growth plan.</strong><p>Collect invoice payments via M-Pesa STK Push. Send customers a payment prompt directly from their invoice. More mobile money networks coming across Africa.</p><div className="africa-provider-list"><span>M-Pesa</span><span>MTN MoMo</span><span>More networks</span></div></div>
</div>
```

**Current availability note:**
```tsx
<small className="africa-availability-note">Payment availability depends on local provider support. Currency support does not mean mobile payments are live in every market.</small>
```

**Replace with:**
```tsx
<small className="africa-availability-note">M-Pesa collection available in Kenya. More networks coming.</small>
```

**Verify:** `npm run build` passes. Dev server: Africa section no longer says "in progress."

---

### FIX 3 — Add bookshop/school supplies to hero personas and update lede

**File:** `web/src/MarketingSite.tsx`

**3a — Hero lede.** Current `<p className="hero-lede">` reads:
```
Create thoughtful quotes, share them in one link, and know exactly when a customer is ready to move forward.
```
Replace with:
```
Quote for any kind of work — from school booklists to building projects. Send a link, track approval, and collect payment by M-Pesa.
```

**3b — Persona chips.** Current `hero-personas` div reads:
```tsx
<div className="hero-personas">
  <div className="persona-chip">
    <img src={personaStudio} alt="Creative Studios" className="persona-chip-img" />
    <span>Studios</span>
  </div>
  <i />
  <div className="persona-chip">
    <img src={personaTrades} alt="Trades & Contractors" className="persona-chip-img" />
    <span>Trades &amp; Contracting</span>
  </div>
  <i />
  <div className="persona-chip">
    <img src={FACES.personaConsultant} alt="Consultants" className="persona-chip-img" />
    <span>Consultants</span>
  </div>
  <i />
  <span>Growing businesses</span>
</div>
```

Replace with (add two new text-only chips; no new image imports are required — use the emoji icon approach matching the site's existing pattern):
```tsx
<div className="hero-personas">
  <div className="persona-chip">
    <img src={personaStudio} alt="Creative Studios" className="persona-chip-img" />
    <span>Studios</span>
  </div>
  <i />
  <div className="persona-chip">
    <img src={personaTrades} alt="Trades & Contractors" className="persona-chip-img" />
    <span>Trades &amp; Contracting</span>
  </div>
  <i />
  <div className="persona-chip">
    <img src={FACES.personaConsultant} alt="Consultants" className="persona-chip-img" />
    <span>Consultants</span>
  </div>
  <i />
  <div className="persona-chip" style={{ padding: '4px 10px' }}>
    <span>Bookshops &amp; Schools</span>
  </div>
  <i />
  <div className="persona-chip" style={{ padding: '4px 10px' }}>
    <span>Retail &amp; Supply</span>
  </div>
</div>
```

**Verify:** `npm run build` passes. Dev: hero shows five persona chips with no overflow at desktop width.

---

### FIX 4 — Update SEO meta tags in `web/index.html`

**File:** `web/index.html`

**4a — Page title.** Current:
```html
<title>iQuote — Simple business quotations</title>
```
Replace with:
```html
<title>iQuote — Quote, Invoice &amp; Marketplace for African Businesses</title>
```

**4b — Meta description.** Current:
```html
<meta name="description" content="Create, share, and track business quotations with iQuote." />
```
Replace with:
```html
<meta name="description" content="iQuote is a quoting, invoicing and marketplace platform for African SMEs. Create professional quotes, collect M-Pesa payments, and find work through the iQuote marketplace. Supports 26+ African markets including Kenya, Uganda, Tanzania and South Africa." />
```

**4c — Add OG/Twitter/keywords tags.** After the new `<meta name="description">` line, add:
```html
<meta property="og:title" content="iQuote — Quote, invoice and find work across Africa" />
<meta property="og:description" content="Create professional quotes, collect M-Pesa payments, and connect with buyers and suppliers through the iQuote marketplace. Built for African businesses." />
<meta property="og:type" content="website" />
<meta property="og:url" content="https://iquote.trendscore.co.ke" />
<meta property="og:image" content="https://iquote.trendscore.co.ke/og-image.png" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="iQuote — Quote, invoice and find work across Africa" />
<meta name="twitter:description" content="Create professional quotes, collect M-Pesa payments, and connect with buyers and suppliers through the iQuote marketplace." />
<meta name="keywords" content="quoting software Kenya, invoice software Africa, M-Pesa payments, supplier marketplace Kenya, business quotation tool, SME software Africa" />
```

**Verify:** `npm run build` passes. Open build output `web/dist/index.html` and confirm all tags present.

---

### FIX 5 — Add terms & privacy links in signup step 1

**File:** `web/src/MarketingSite.tsx`

**Location:** signup step 1 form, the `<small className="terms-note">` element reads:
```tsx
<small className="terms-note">By continuing, you agree to iQuote's terms and privacy policy.</small>
```
Replace with:
```tsx
<small className="terms-note">By continuing, you agree to iQuote's <a href="/terms" target="_blank" rel="noopener noreferrer">terms of service</a> and <a href="/privacy" target="_blank" rel="noopener noreferrer">privacy policy</a>.</small>
```

No CSS change needed — `.terms-note` already exists in `MarketingSite.css`.

**Verify:** `npm run build` passes. Dev: signup step 1 shows clickable links in the terms note.

---

### FIX 6 — Add industry catalogue explanation to business type selector

**File:** `web/src/MarketingSite.tsx`

**Location:** signup step 3 form, inside the `<form onSubmit={...}>` for step 3. Find the Business type `<label>` block:
```tsx
<label>Business type<select required value={businessType} onChange={event => setBusinessType(event.target.value)}><option value="" disabled>Choose a business type</option>{industryTypes.map((option) => <option key={option.slug} value={option.name}>{option.name}</option>)}</select></label>
```
Replace with (add `<small>` immediately after `</select>`, before `</label>`):
```tsx
<label>Business type<select required value={businessType} onChange={event => setBusinessType(event.target.value)}><option value="" disabled>Choose a business type</option>{industryTypes.map((option) => <option key={option.slug} value={option.name}>{option.name}</option>)}</select><small className="field-hint">We'll pre-load a price list, service catalogue and quote templates for your industry. You can customise everything.</small></label>
```

**File:** `web/src/MarketingSite.css`

Append to the end of the file (before the final newline, after the last rule block):
```css
.field-hint {
  display: block;
  margin-top: 4px;
  font-size: 0.78rem;
  color: #6b7280;
  line-height: 1.4;
}
```

**Verify:** `npm run build` passes. Dev: signup step 3 shows helper text below the business type dropdown.

---

### FIX 7 — Fix offline page brand colours

**File:** `web/public/offline.html`

Apply all edits within the `<style>` block.

**7a — Background.** Change:
```css
:root { color-scheme: light; font: 16px/1.5 system-ui, sans-serif; color: #0a1128; background: #f4f8fd; }
```
To:
```css
:root { color-scheme: light; font: 16px/1.5 system-ui, sans-serif; color: #0a1128; background: #fbfcfa; }
```

**7b — Brand mark class background.** Change:
```css
.mark { display: grid; width: 36px; height: 36px; place-items: center; border-radius: 9px; background: #0052ff; color: white; font-size: 15px; }
```
To:
```css
.mark { display: grid; width: 36px; height: 36px; place-items: center; border-radius: 9px; background: #176b4b; color: white; font-size: 15px; }
```

**7c — Button background.** Change:
```css
button { margin-top: 22px; padding: 10px 16px; border: 0; border-radius: 7px; background: #0052ff; color: white; font: inherit; font-weight: 650; cursor: pointer; }
```
To:
```css
button { margin-top: 22px; padding: 10px 16px; border: 0; border-radius: 7px; background: #176b4b; color: white; font: inherit; font-weight: 650; cursor: pointer; }
```

**7d — Brand mark text.** In `<body>`, change:
```html
<span class="mark">Q.</span>iQuote
```
To:
```html
<span class="mark">iQ</span>iQuote
```

**Verify:** Open `web/public/offline.html` directly in a browser; brand mark shows "iQ" in green, button is green, background is warm white `#fbfcfa`.

---

### FIX 8 — Update PWA manifest description

**File:** `web/public/manifest.webmanifest`

Change:
```json
"description": "Create, share, and track business quotations.",
```
To:
```json
"description": "Quote, invoice, collect M-Pesa payments and find work — Africa's business workspace.",
```

**Verify:** `npm run build`. Check `web/dist/manifest.webmanifest` for the updated string (Vite copies public files verbatim to dist).

---

### FIX 9 — Add marketplace feature card to features section

**File:** `web/src/MarketingSite.tsx`

**Location:** `<div className="feature-grid">` currently contains three `<article className="feature-card">` elements. After the closing `</article>` of the third card (the "Know what happens next" card), add a fourth:
```tsx
<article className="feature-card">
  <div className="feature-image-container" style={{ display: 'grid', placeItems: 'center', background: '#f1f6f1' }}>
    <span style={{ fontSize: '2.5rem' }}>◎</span>
  </div>
  <span className="feature-number">04</span>
  <h3>Find work through iQuote Market</h3>
  <p>Buyers post requests. Verified suppliers receive private invitations and submit proposals. The winning bid flows into your workspace as a quote.</p>
  <a className="feature-link" href="/market">Explore the marketplace <span>↗</span></a>
</article>
```

Note on CSS: `feature-link` is not a named class in `MarketingSite.css` but the `<a>` rule inside `.feature-card a` applies to any anchor child — the `href="/market"` link will be styled correctly without a new class. The `feature-grid` currently uses `grid-template-columns: repeat(3, 1fr)` — adding a fourth card will wrap it. No CSS change is required unless a strict 4-column layout is desired; at current responsive breakpoints the fourth card will appear below in a consistent style.

**Verify:** `npm run build`. Dev: features section shows 4 cards; the 4th links to `/market`.

---

### FIX 10 — Add PWA install banner section

**File:** `web/src/MarketingSite.tsx`

**Location:** Between the `site-features` section and the `site-africa` section. Find the closing `</section>` of `site-features` (the section with `id="features"`), then add immediately after it and before `<section className="site-africa">`:
```tsx
<section className="site-pwa-banner">
  <div className="pwa-banner-inner">
    <span className="pwa-icon">📱</span>
    <div>
      <strong>Works on any phone — install iQuote to your home screen</strong>
      <p>iQuote runs offline. Add it to your home screen from your browser menu for instant access, even without signal.</p>
    </div>
    <span className="pwa-badge">Free · No app store needed</span>
  </div>
</section>
```

**File:** `web/src/MarketingSite.css`

Append after the `.field-hint` rule added in FIX 6:
```css
.site-pwa-banner {
  background: #f0f9f4;
  border-top: 1px solid #d1fae5;
  border-bottom: 1px solid #d1fae5;
  padding: 16px 24px;
}
.pwa-banner-inner {
  max-width: 900px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}
.pwa-icon { font-size: 1.5rem; }
.pwa-banner-inner > div { flex: 1; min-width: 200px; }
.pwa-banner-inner strong { font-size: 0.95rem; color: #0f4c35; }
.pwa-banner-inner p { font-size: 0.82rem; color: #4b5563; margin: 2px 0 0; }
.pwa-badge { font-size: 0.75rem; background: #dcfce7; color: #166534; padding: 4px 10px; border-radius: 20px; white-space: nowrap; }
```

**Verify:** `npm run build`. Dev: a slim green banner appears between the features grid and the Africa section.

---

### FIX 11 — Add "Pay by M-Pesa" WhatsApp hint on public invoice page

**File:** `web/src/PublicProjectDetails.tsx`

**Location:** Inside the `{invoice && ...}` block, after the `<p className="public-project-updated">` line and before the closing `</article>` of the invoice card. The exact anchor is the last `<p>` tag in the invoice article:
```tsx
<p className="public-project-updated">Issued {dateLabel(invoice.issueDate)} · This invoice is linked to your accepted quotation.</p>
```

Add immediately after that `<p>`:
```tsx
{invoice.balanceDue > 0 && (
  <div className="public-pay-hint">
    <p className="pay-hint-text">Ready to pay? Contact your supplier to arrange M-Pesa payment.</p>
    <a
      className="whatsapp-share-btn"
      href={`https://wa.me/?text=${encodeURIComponent(`Hi, I'd like to pay for invoice ${invoice.invoiceNumber} (${invoice.currency} ${invoice.balanceDue.toLocaleString()}). Please send me the M-Pesa payment details.`)}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      💬 Message on WhatsApp
    </a>
  </div>
)}
```

**File:** `web/src/Workspace.css`

This is where all public page styles live (confirmed: `.public-project-portal`, `.public-invoice-card` etc. are in `Workspace.css`). Append after the existing public page rules (search for `.public-feed-footnote` or the last `.public-` rule, around line 1005–1006):
```css
.public-pay-hint {
  margin-top: 14px;
  padding: 14px 16px;
  background: #f0faf5;
  border: 1px solid #d1f0e0;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.pay-hint-text {
  margin: 0;
  color: #3d6e55;
  font-size: 12px;
  line-height: 1.5;
}
.whatsapp-share-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  background: #25d366;
  color: #fff;
  text-decoration: none;
  font-size: 12px;
  font-weight: 600;
  border-radius: 6px;
  white-space: nowrap;
  transition: background 0.15s ease;
}
.whatsapp-share-btn:hover { background: #1aad4e; }
```

**Verify:** `npm run build` with no TS errors. Dev: view a public invoice page that has `balanceDue > 0`; the green hint bar with WhatsApp button appears below the issued date.

---

### FIX 12 — Add iQuote referral nudge on public quote page

**File:** `web/src/PublicQuote.tsx`

**Location:** The outermost `<main className="public-quote-page">` closes with:
```tsx
    </main>
  )
}
```
Just before the closing `</main>` tag (after the `<div className="public-quote-followup">` closing tag), add:
```tsx
<div className="iquote-referral-nudge">
  <span>Does your business send quotes?</span>
  <a href="https://iquote.trendscore.co.ke" target="_blank" rel="noopener noreferrer">
    Try iQuote free →
  </a>
</div>
```

**File:** `web/src/Workspace.css`

Append immediately after the `.whatsapp-share-btn` rules added in FIX 11:
```css
.iquote-referral-nudge {
  text-align: center;
  padding: 20px;
  font-size: 0.82rem;
  color: #9ca3af;
  border-top: 1px solid #f3f4f6;
  margin-top: 32px;
  max-width: 1180px;
  margin-left: auto;
  margin-right: auto;
}
.iquote-referral-nudge a {
  color: #176b4b;
  text-decoration: none;
  font-weight: 500;
  margin-left: 8px;
}
.iquote-referral-nudge a:hover { text-decoration: underline; }
```

**Verify:** `npm run build`. Dev: public quote page has a subtle footer nudge at the very bottom. The nudge should not appear on the error/unavailable state (it only renders when `quote` is loaded and the `<main>` body renders fully).

---

### FIX 13 — Update plans section to mention marketplace

**File:** `web/src/MarketingSite.tsx`

**Location:** The `planFeatures` function (around line 73 in the original, search for `function planFeatures`).

Current:
```tsx
function planFeatures(id: Plan, quotes: number, users: number): string[] {
  const volume = `Up to ${quotes.toLocaleString('en-KE')} new quotes a month`
  const people = users === 1 ? '1 user' : `Up to ${users} users`
  if (id === 'STARTER') return [volume, 'Branded quotes shared by one link', 'Customer approval and tracking', 'Invoices and payment records', people]
  if (id === 'GROWTH') return ['Everything in Starter', volume, 'Jobs and milestones', 'Collect customer payments by M-Pesa', 'Business reports', people]
  return ['Everything in Growth', volume, 'Team roles: owner, admin, member', 'Send quotes from your own email domain', people]
}
```

Replace with:
```tsx
function planFeatures(id: Plan, quotes: number, users: number): string[] {
  const volume = `Up to ${quotes.toLocaleString('en-KE')} new quotes a month`
  const people = users === 1 ? '1 user' : `Up to ${users} users`
  if (id === 'STARTER') return [volume, 'Branded quotes shared by one link', 'Customer approval and tracking', 'Invoices and payment records', people]
  if (id === 'GROWTH') return ['Everything in Starter', volume, 'Jobs and milestones', 'Collect customer payments by M-Pesa', 'iQuote Market (post RFQs, receive proposals)', 'Business reports', people]
  return ['Everything in Growth', volume, 'Team roles: owner, admin, member', 'Send quotes from your own email domain', 'iQuote Market + Procurement panel', people]
}
```

**Verify:** `npm run build`. Dev: plans section Growth card lists "iQuote Market (post RFQs, receive proposals)" and Team card lists "iQuote Market + Procurement panel".

---

## Recommended implementation order

Apply fixes in this sequence to minimise merge conflicts and keep the build green after each change:

1. **FIX 4** — `index.html` only; isolated, no TSX touches.
2. **FIX 8** — `manifest.webmanifest` only; isolated.
3. **FIX 7** — `offline.html` only; isolated.
4. **FIX 13** — `planFeatures` function at the top of `MarketingSite.tsx`; a one-function edit, easy to verify.
5. **FIX 2** — Africa section copy in `MarketingSite.tsx`; self-contained section.
6. **FIX 1** — All marketplace "coming soon" removals in `MarketingSite.tsx`; largest set of edits, do last in the TSX file among the first group.
7. **FIX 3** — Hero lede and personas in `MarketingSite.tsx`.
8. **FIX 5** — Terms note in signup step 1 of `MarketingSite.tsx`.
9. **FIX 6** — Business type hint in signup step 3 + CSS append to `MarketingSite.css`.
10. **FIX 9** — Fourth feature card in `MarketingSite.tsx`.
11. **FIX 10** — PWA banner section in `MarketingSite.tsx` + CSS append to `MarketingSite.css`.
12. **FIX 11** — WhatsApp pay hint in `PublicProjectDetails.tsx` + CSS append to `Workspace.css`.
13. **FIX 12** — Referral nudge in `PublicQuote.tsx` + CSS append to `Workspace.css`.

After all fixes: `cd web && npm run build` must complete with zero errors.
