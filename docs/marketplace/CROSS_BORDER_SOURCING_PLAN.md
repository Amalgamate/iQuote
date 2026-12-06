# Cross-border sourcing — China to East Africa

**Status:** Design only. No schema change, no migration, no code until this document is reviewed.
**Scope:** Let an East African buyer obtain a comparable quote from a Chinese supplier, sourced through a locally accountable agent, with a landed cost the buyer can trust.
**Prerequisite reading:** `PROPOSAL.md` §3.2 (RFQ to award), `api/src/proposal-scoring.ts`, `api/src/marketplace-sourcing-ai.ts`, `docs/marketplace/STAGE13_SCHEMA_DESIGN.md`

---

## 1. The problem, stated honestly

A Kenyan buyer who wants 500 copies of a title printed in China faces a choice today:

1. **Pay a middleman.** The Nairobi sourcing agent quotes a single all-in figure. The buyer cannot see the factory price, the freight, the duty, or the margin. This is the current market and it works — which is why people use it.
2. **Do it themselves.** Contact a factory on Alibaba, get a FOB price in USD, then discover that freight, 25% duty, clearing, and last-mile add 35–55% on top, that the factory wants 30% deposit by wire, and that nobody will answer the phone when 8% of the shipment is damaged.

The platform today can carry a Chinese supplier's quote to a Kenyan buyer. It cannot make that quote **comparable** to a local one, and it cannot make it **safe** to act on. Those two gaps are the feature.

The value is not "access to Chinese suppliers" — Alibaba already provides that. The value is **a landed cost computed from declared inputs, with every assumption visible, and a local party who is accountable for the shipment.**

---

## 2. What already exists (verified against the code)

Do not rebuild any of this.

| Capability | Where | State |
| --- | --- | --- |
| Public AI sourcing intake, no login to preview | `POST /api/public/marketplace/source-preview` | Working, public, rate-limited |
| Deterministic line-item extraction | `api/src/sourcing-extract.ts` | Working — the model never decides what was asked for |
| Supplier suggestion + code-side re-filter | `marketplace-sourcing-ai.ts` `categoryMatches`, `locationFits` | Working — model cannot invent a supplier |
| Catalogue price linkage | `findCatalogueMatch` → `ServiceItem.defaultPrice` | Working — price is the supplier's own |
| RFQ → invite → proposal → award → PO | `RFQ`, `RFQInvitation`, `MarketplaceProposal`, `PurchaseOrder` | Working behind pilot flags |
| Deterministic proposal ranking | `api/src/proposal-scoring.ts` | Built, 29 tests |
| Guardrailed AI narration | `api/src/proposal-ai.ts` | Built |
| Supplier verification + pilot gate | `verificationStatus`, `pilotCohort`, superadmin approve/reject | Working |
| Business-setup scope registry | `requestScope` + `scopeBySlug` in `scope-forms.ts` (20 scopes) | Working |

**The lane is built. What is missing is everything that makes a Chinese supplier usable on it.**

---

## 3. What is missing (verified)

| Gap | Evidence | Consequence |
| --- | --- | --- |
| No supplier origin | `MarketplaceProfile` has `coverageAreas Json` only, no country field | `locationFits` treats origin as a delivery zone. A Guangzhou supplier cannot be expressed without lying about coverage. |
| No FX anywhere | `grep exchangeRate\|forex\|conversionRate` across `api/src` and `schema.prisma` returns one hit: a Casio FX-82ES calculator product | A USD quote and a KES quote cannot be compared at all |
| No landed cost | No freight, duty, clearing, or insurance fields on `MarketplaceProposal` or `PurchaseOrder` | FOB unit price and delivered unit price are silently treated as the same number |
| No Incoterms | No field | FOB / CIF / DDP is the most consequential word in a Chinese quote and has nowhere to live |
| China absent from currency map | `index.ts:1691` covers 27 African countries + UK/US | A Chinese signup silently gets `USD` — correct by accident |
| Tax model is Kenya-only | `defaultTaxRate = country === 'Kenya' ? 16 : 0` | China export VAT rebate is not Kenyan VAT; the field must stay null, not 16 |
| Ranking refuses cross-currency | `proposal-scoring.ts:226` `currencyWarning` | Honest but useless: tells the buyer the comparison cannot be done |

### 3.1 The seam where this bites

`proposal-scoring.ts` currently emits:

> `Proposals are quoted in KES, USD. Scores use the numeric totals as quoted and do not convert between currencies, so compare within a currency before deciding.`

**Do not simply add a rate here.** Converting at a spot rate produces a ranking that is confidently wrong, because the cheapest FOB price is usually the most expensive landed option. That inversion is precisely why the middleman exists. The fix must compare **landed totals**, not quoted totals.

---

## 4. The agent model (decided)

The fourth role. A Kenyan sourcing agent who already does this trade manually, listed on the platform as the accountable local party.

**Why an agent and not direct factory signup:**
- The agent is verifiable. You can meet them, contract them, and hold them liable. A Chinese business licence (`营业执照`) cannot be checked against a Kenyan registry at your scale.
- The agent already holds the relationships, the freight consolidator, and the clearing agent.
- The agent absorbs the deposit risk that iQuote must not take on.

**Why the platform must constrain them:** an agent sees the buyer's requirement and the factory's real price, and controls what each side hears. Left unconstrained, that is the middleman problem rebuilt inside the product.

### 4.1 Non-negotiable rules for the agent role

1. **The margin is a declared line, not a hidden spread.** `agentFee` is visible to the buyer as a separate amount. If the agent can edit the buyer-facing price without the buyer seeing the delta, the feature has failed.
2. **The platform computes the landed cost; the agent supplies inputs.** Freight quote, clearing quote, and factory price are agent inputs and are labelled as such. The duty rate and FX rate are **never** agent inputs.
3. **The agent is the accountable party for the factory.** The factory record carries `originVerification: 'AGENT_VOUCHED'`, not `VERIFIED`. The badge must never imply more than it means.
4. **No iQuote payment rail touches a foreign supplier in phase 1.** See §7.

### 4.2 Business setup scope

Add a `sourcing_agent` scope to the registry in `api/src/scope-forms.ts`, alongside the existing 20. It defines the public request form fields and the setup questions. This is a small, clean change because `requestScope` is already validated via `scopeBySlug` at `index.ts:7131`.

New scope fields:
- Countries sourced from (default: China)
- Ports of entry served (Mombasa, Dar es Salaam, Djibouti)
- Categories handled (allowlist — see §8)
- Whether they hold a consolidated container service (drives freight basis options)

---

## 5. FX and duty — the trust boundary

**Principle: the platform computes what it can prove and refuses to invent the rest.**

### 5.1 Exchange rates

```
ExchangeRate
  id            String   @id @default(cuid())
  baseCurrency  String   // 'USD'
  quoteCurrency String   // 'KES'
  rate          Decimal  @db.Decimal(18, 6)
  asOf          Date     // day-level, one row per pair per day
  source        String   // 'SUPERADMIN' | 'FEED'
  sourceNote    String?
  createdBy     String?
  createdAt     DateTime @default(now())

  @@unique([baseCurrency, quoteCurrency, asOf])
```

Rules:
- **Superadmin-set in phase 1.** No live feed. One row per day per pair. Zero dependency, zero cost, fully auditable.
- **Immutable once used.** A quote records `exchangeRateId`. Rates are superseded, never edited. The audit trail is the point.
- **Staleness blocks conversion.** A rate older than **48 hours** refuses to convert, and the comparison falls back to today's honest `currencyWarning`. A stale rate is worse than no rate because it looks authoritative.
- **Always show the rate and its date.** `KES 96,400 (at 129.4, 5 Dec)`. Never a bare converted number.

### 5.2 Duty

Duty is a lookup, not a rate. It depends on HS code and changes with Kenya's Finance Act.

```
DutyRate
  id            String   @id @default(cuid())
  country       String   // 'KE'
  hsPrefix      String   // '4901' — matched by longest prefix
  description   String
  ratePercent   Decimal  @db.Decimal(5, 2)
  effectiveFrom DateTime
  sourceNote    String?  // e.g. 'Finance Act 2024, First Schedule'
  @@unique([country, hsPrefix, effectiveFrom])
```

Rules:
- **Hardcode nothing in application code.** No `if (books) rate = 0`.
- **Missing HS code means "duty unknown".** The landed cost returns `dutyKnown: false`, the comparison is marked incomplete, and **the proposal cannot be recommended**. It does not default to 0% or 25%. Guessing duty is how a buyer loses money on a shipment they already paid a deposit on.
- HS code lives on the catalogue item (`ServiceItem.hsCode`), because duty attaches to goods, not to suppliers.

### 5.3 Freight

Freight is an input, never a guess. `MarketplaceProposal` records it with its basis:

- `freightBasis`: `PER_KG` | `PER_CBM` | `FLAT`
- `freightAmount`, `freightCurrency`
- `freightQuotedBy`: agent organisation id
- `freightValidUntil` — a freight quote that has expired is treated as unknown

---

## 6. Landed cost engine

New module `api/src/landed-cost.ts`. Pure functions, no database, no network — same discipline as `proposal-scoring.ts`, so it is unit-testable without mocks.

```ts
export type LandedCostInput = {
  goodsValue: number
  goodsCurrency: string
  incoterm: 'FOB' | 'CIF' | 'CFR' | 'DDP' | 'EXW'
  freight?: { amount: number; currency: string; basis: 'PER_KG' | 'PER_CBM' | 'FLAT'; validUntil?: string | null } | null
  insurance?: { amount: number; currency: string } | null
  duty?: { hsCode: string | null; ratePercent: number | null; sourceNote?: string | null } | null
  clearing?: { amount: number; currency: string } | null
  lastMile?: { amount: number; currency: string } | null
  agentFee?: { amount: number; currency: string } | null
  rates: Array<{ base: string; quote: string; rate: number; asOf: string }>
  targetCurrency: string
  asOf: string
}

export type LandedCostResult = {
  landedTotal: number | null
  landedUnit: number | null
  targetCurrency: string
  lines: Array<{ label: string; amount: number | null; currency: string; converted: number | null; note?: string }>
  /** False when any required input is missing — the total is then null, not partial. */
  complete: boolean
  /** Reasons the total could not be computed. Empty when complete. */
  blockers: string[]
  /** Every rate used, so the figure can be reproduced. */
  ratesUsed: Array<{ pair: string; rate: number; asOf: string; stale: boolean }>
  assumptions: string[]
  confidence: 'HIGH' | 'MEDIUM' | 'LOW'
}
```

### 6.1 The rules that keep it honest

1. **`landedTotal` is `null` when incomplete — never a partial sum.** A total that silently omits duty is a lie with a decimal point. The UI shows the blockers instead.
2. **DDP quotes are already landed.** If `incoterm === 'DDP'`, freight, duty and clearing are *included* in `goodsValue` and must not be added again. Double-counting a DDP quote is the most common way to make a Chinese quote look 40% too expensive. The engine must branch on incoterm before summing.
3. **CIF includes freight and insurance, excludes duty.** CFR includes freight, excludes insurance and duty. EXW excludes everything including export clearance. Each incoterm changes which lines are additive.
4. **Currency conversion happens once, at the end, per line, using a rate recorded in `ratesUsed`.** Never convert a converted figure.
5. **`confidence` is `LOW` whenever any line was estimated rather than quoted**, and the comparison UI must show it. A high-confidence ranking on low-confidence inputs is the failure mode to avoid.

### 6.2 Integration with scoring

`scoreProposals` gains a `costBasis` input: `'QUOTED' | 'LANDED'`.

- `'QUOTED'` — current behaviour, single-currency only, keeps the existing warning.
- `'LANDED'` — every proposal is reduced to a landed total in the buyer's currency before scoring. Proposals that are `!complete` are marked `nonCompliant` with reason "landed cost could not be computed: {blockers}" — still ranked and visible, never recommended. This mirrors the existing partial-pricing rule exactly.

The `currencyWarning` becomes a `conversionNote` naming the rates and dates used, or, when a rate is stale or missing, an explicit refusal that keeps today's wording.

---

## 7. Money and risk — what is deliberately out of scope

**Phase 1 does not move money across borders.**

- Flow B (merchant collection, `TenantPaymentSettings` → `InvoicePaymentAttempt`) stays domestic.
- The agent invoices the buyer in KES locally. iQuote records the transaction, the landed cost, and the agent fee.
- The factory deposit is between the buyer and the agent, outside the platform.
- **Hard rule:** no iQuote payment rail may be pointed at a foreign supplier in phase 1. This is enforced in code, not by policy note.

Why: cross-border prepayment is the single largest fraud vector in this trade, and iQuote has no escrow, no dispute adjudication capacity, and no ability to recover funds from a Chinese bank account. Holding money you cannot recover is worse than not holding it.

`MarketplaceDispute` exists and is used for domestic PO disputes. Cross-border disputes in phase 1 route to the agent as the accountable party.

---

## 8. Security review

Ordered by severity. Each has a concrete mitigation, not a policy statement.

### 8.1 Agent as man-in-the-middle (HIGH)

The structural risk. An agent controls information flow between buyer and factory.
**Mitigation:** `agentFee` is a declared, visible line. Factory price and agent fee are separate fields on the proposal. The platform computes the landed cost, so the agent cannot hide cost inside a single all-in figure. Buyer-facing price deltas are always shown.

### 8.2 Supplier identity is unverifiable (HIGH)

**Mitigation:** Do not pretend. The agent is verified (local, contractable, liable). The factory is `originVerification: 'AGENT_VOUCHED'`. The `VERIFIED` badge keeps exactly its current meaning — nothing weaker is allowed to display it. UI copy states plainly that the factory's identity was vouched for by the named agent, not independently checked by iQuote.

### 8.3 Public, unauthenticated document intake (HIGH)

`POST /api/public/marketplace/source-preview` is public, accepts file uploads, extracts text, and feeds up to 12,000 chars to the model.
**Mitigation:** the deterministic extractor is the real defence — line items never come from the model. The prompt already instructs that document text is untrusted data, but that is a request to a 1.5B model, not a guarantee. Treat agent-supplied text as equally untrusted. Add a per-IP and per-agent rate limit on preview calls. Do not log extracted text containing buyer PII.

### 8.4 Data export to a foreign party (MEDIUM)

A Kenyan school's booklist reaching a Chinese supplier is a data export.
**Mitigation:** suppliers see the requirement only after the buyer sends the RFQ (already true). The agent sees buyer identity only after the buyer accepts the agent's participation. Explicit consent line on the sourcing form naming that the requirement may be shared with an overseas supplier.

### 8.5 Restricted and counterfeit goods (MEDIUM)

**Mitigation:** cross-border category allowlist in phase 1 — books, stationery, hardware, electronics, uniforms, printing. **No pharmaceuticals, no food, no medical devices, no cosmetics.** Enforced server-side on the RFQ category, not in the UI.

### 8.6 Rate manipulation (MEDIUM)

If an agent could set FX or duty, they could inflate landed cost and hide margin.
**Mitigation:** both are platform-set only. Agent inputs are restricted to freight, clearing, last-mile, and the factory price — each labelled with who supplied it.

### 8.7 Freight quote expiry (LOW)

**Mitigation:** `freightValidUntil`. An expired freight quote makes the landed cost incomplete rather than silently stale.

### 8.8 Tenant isolation

Every new query is scoped by `organisationId`. The agent's view of a buyer's requirement is granted by an explicit invitation record, not by a role check alone. Reuse the existing `requireAuth` + `organisationId` pattern.

---

## 9. Schema changes

All additive. No field removed, no type narrowed. Production applies these via `prisma migrate deploy` only — `db push` is prohibited on production (see `MEMORY.md`).

### 9.1 `MarketplaceProfile`

```prisma
  /// AGENT added to the existing SUPPLIER | BUYER | BOTH set.
  /// Country the supplier actually ships from. Distinct from coverageAreas,
  /// which stays a delivery-zone concept.
  originCountry      String?   @default("KE")
  /// Countries this supplier will ship to. Domestic suppliers leave empty and
  /// rely on coverageAreas; foreign suppliers must populate this.
  shipsTo            Json      @default("[]")
  /// Accepted trade terms, e.g. ["FOB", "CIF", "DDP"].
  incoterms          Json      @default("[]")
  leadTimeDaysMin    Int?
  leadTimeDaysMax    Int?
  minimumOrderValue  Decimal?  @db.Decimal(14, 2)
  minimumOrderCurrency String? @default("USD")
  /// How the factory's identity was established. Never 'VERIFIED' for a foreign
  /// factory — iQuote has not checked it and must not imply that it has.
  originVerification String?   @default("NONE") // NONE | AGENT_VOUCHED
  /// Set on AGENT profiles: the ports and countries they handle.
  sourcingFrom       Json      @default("[]")
  @@index([originCountry, verificationStatus])
```

### 9.2 `MarketplaceProposal`

```prisma
  incoterm        String?  @default("FOB")
  freightAmount   Decimal? @db.Decimal(14, 2)
  freightCurrency String?
  freightBasis    String?  // PER_KG | PER_CBM | FLAT
  freightValidUntil DateTime?
  insuranceAmount Decimal? @db.Decimal(14, 2)
  dutyRatePercent Decimal? @db.Decimal(5, 2)
  dutyHsCode      String?
  clearingAmount  Decimal? @db.Decimal(14, 2)
  lastMileAmount  Decimal? @db.Decimal(14, 2)
  agentFeeAmount  Decimal? @db.Decimal(14, 2)
  /// The rate row used for any conversion shown to the buyer. Immutable.
  exchangeRateId  String?
  /// Cached landed total in the buyer's currency, recomputed on read. Never
  /// trusted for accounting; the engine is the source of truth.
  landedTotal     Decimal? @db.Decimal(14, 2)
  landedCurrency  String?
  landedComplete  Boolean  @default(false)
```

### 9.3 `ServiceItem`

```prisma
  /// Drives duty lookup. Duty attaches to goods, not suppliers.
  hsCode String?
```

### 9.4 New models

`ExchangeRate` and `DutyRate` as specified in §5.

### 9.5 Currency map

Add `China: 'USD'` to the map at `index.ts:1691` — explicit rather than falling through. Add `'CNY'` support to the rate table for domestic-China quotes, but keep USD as the export default because that is what Chinese factories actually quote in.

### 9.6 Tax

`defaultTaxRate` must remain `null` for a China-origin supplier. China's export VAT rebate is not Kenyan VAT, and setting 16% would inflate every Chinese quote by a tax that is never charged. The existing `country === 'Kenya' ? 16 : 0` logic already yields 0 for China — add an explicit comment so nobody "fixes" it later.

---

## 10. Matching changes

`locationFits` in `marketplace-sourcing-ai.ts` currently treats every supplier as local:

```ts
return requested.includes(covered) || covered.includes(requested) || /nationwide|across kenya|.../.test(covered)
```

Replace with an origin-aware predicate. **Two different questions, not one stretched one:**

```ts
function supplierFits(candidate: SourcingCandidate, requestLocation: string): boolean {
  // Domestic: must cover the location, as today.
  if (!candidate.originCountry || candidate.originCountry === 'KE') {
    return locationFits(candidate.coverageAreas, requestLocation)
  }
  // Foreign: must ship to the buyer's country. Coverage areas are irrelevant.
  return candidate.shipsTo.some((country) => normalise(country) === normalise(requestCountry))
}
```

`SourcingCandidate` gains `originCountry`, `shipsTo`, `incoterms`, `leadTimeDaysMax`. The model may *suggest* a Chinese supplier, but the code decides eligibility — the existing discipline holds.

**Ordering:** domestic suppliers rank before foreign ones in the sourcing preview unless the buyer explicitly asks for international sourcing or the category has no domestic match. A Chinese quote for a book that a Nairobi supplier stocks is noise.

---

## 11. API surface

| Route | Change |
| --- | --- |
| `POST /api/public/marketplace/source-preview` | Include origin in candidates; origin-aware filter; optional `sourceInternationally` flag |
| `POST /api/marketplace/rfqs/:id/compare` | Accept `costBasis: 'QUOTED' \| 'LANDED'`; default `'LANDED'` when any proposal is foreign |
| `POST /api/marketplace/proposals/:id/landed-cost` | New — compute or recompute landed cost for one proposal |
| `PATCH /api/marketplace/proposals/:id/costs` | New — agent supplies freight, clearing, last-mile |
| `GET/PUT /api/superadmin/exchange-rates` | New — superadmin sets daily rates |
| `GET/PUT /api/superadmin/duty-rates` | New — superadmin maintains the HS lookup |
| `PATCH /api/marketplace/profile` | Accept the new origin and trade-term fields |
| `POST /api/business/setup` | Accept `requestScope = 'sourcing_agent'` (already generic via `scopeBySlug`) |

---

## 12. Test matrix

New test files, following the existing style in `api/tests/proposal-scoring.test.ts`.

**`api/tests/landed-cost.test.ts`**
1. FOB plus freight, insurance, duty, clearing, last mile sums correctly
2. DDP does not double-count freight and duty
3. CIF adds duty but not freight
4. CFR adds insurance and duty but not freight
5. EXW adds export clearance
6. Missing duty rate yields `complete: false` and `landedTotal: null`
7. Missing HS code yields `complete: false` — never 0% duty
8. Stale rate (older than 48h) refuses conversion and blocks completeness
9. Conversion happens once per line; no double conversion
10. Expired freight quote blocks completeness
11. Zero goods value is handled without division by zero in `landedUnit`
12. `ratesUsed` records every pair applied, so the figure is reproducible

**`api/tests/cross-border-scoring.test.ts`**
13. A cheap FOB Chinese quote with high duty ranks below an expensive local quote
14. The same Chinese quote wins when duty is low — the engine must not always favour local
15. An incomplete landed cost is `nonCompliant` and never recommended
16. `costBasis: 'QUOTED'` preserves today's behaviour exactly
17. Mixed currencies without a rate keeps the current warning verbatim
18. A KES-only comparison is unaffected by the new code path

**`api/tests/sourcing-origin.test.ts`**
19. A domestic supplier must cover the requested location
20. A foreign supplier must ship to the buyer's country; coverage is ignored
21. A foreign supplier is excluded when it does not ship to that country
22. Domestic suppliers sort before foreign ones
23. `sourceInternationally: true` promotes foreign matches

**`api/tests/agent-role.test.ts`**
24. An AGENT profile cannot be created with `originVerification: 'VERIFIED'`
25. `agentFee` is visible in the buyer's proposal payload
26. A foreign supplier's `defaultTaxRate` is null, never 16
27. A cross-border RFQ in a non-allowlisted category is rejected server-side
28. Tenant isolation: an agent cannot read an RFQ it was not invited to

---

## 13. Rollout

**Phase 1 — Origin and terms (small, safe)**
- `MarketplaceProfile` origin fields, `sourcing_agent` scope, China in the currency map
- Origin-aware `supplierFits`
- Backfill `originCountry` from `Organisation.country`
- Tests 19–23, 26
- Ships without any money logic. Makes the marketplace stop pretending every supplier is local.

**Phase 2 — Landed cost (the real feature)**
- `ExchangeRate`, `DutyRate`, `landed-cost.ts`, proposal cost fields
- `costBasis` in scoring
- Superadmin rate and duty screens
- Tests 1–18
- This is where the value is. Expect the bulk of the effort.

**Phase 3 — Agent workflow**
- AGENT role, verification path, agent cost entry, agent fee visibility
- Cross-border dispute routing to the agent
- Tests 24, 25, 27, 28

**Phase 4 — Deferred, needs its own decision**
- Automated FX feed
- Escrow / deposit handling
- Factory verification beyond agent vouching
- Multiple source countries (Turkey, India, UAE)

---

## 14. Open questions for review

1. **Should a foreign proposal be allowed to win on price alone in phase 1?** My view: yes, but only when `landedComplete` and `confidence` is `MEDIUM` or better, and the UI must show the landed breakdown before the recommendation. A buyer who sees "cheapest landed, KES 312,000, duty 25% at HS 4901, freight quoted by X on 3 Dec, valid to 17 Dec" is making an informed choice. One who sees "cheapest" is not.
2. **Who owns the freight quote — agent or buyer?** My view: the agent quotes it, the buyer may override it with their own forwarder's quote, and the override is labelled. Both are legitimate.
3. **Should `landedTotal` be cached on the proposal?** Caching is convenient but goes stale when a rate is superseded. My view: cache it, but recompute on read in `compare` and never trust the cache for anything financial. The cache exists only so the proposal list can show a number without running the engine 20 times.
4. **Deposit tracking.** The agent takes 30% from the buyer. Should the platform record it? My view: record it as an informational field on the PO, not as a payment. It must not create an `InvoicePaymentAttempt`.

---

## 15. What this does not do

Stated plainly so nobody expects it:

- It does not verify a Chinese factory. The agent vouches; iQuote records who vouched.
- It does not hold or move cross-border money.
- It does not guarantee a shipment arrives, is undamaged, or matches specification.
- It does not replace the agent. It makes the agent's arithmetic auditable.
- It does not compute freight. Freight is quoted by a human and recorded with its basis and expiry.

The claim it *does* make: **every figure in a cross-border comparison traces to a declared input, and the platform refuses to produce a total it cannot justify.**
