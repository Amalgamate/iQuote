# Industry coverage gap — audit and proposed packs

**Status:** Audit complete. Pack definitions below are ready to implement.
**Trigger:** "where do movers and packers fall in, check a little bit more in industries that we have left out, transport etc"
**Answer to the question asked:** Movers and packers fall into **`generalPack`** — the generic four-item fallback. So do transport, courier, freight, logistics, healthcare, creative studios, and water solutions.

---

## 1. The audit method

Not guessed. Three sources cross-checked:

1. **Code fallback** — `api/src/industry-packs.ts`, 21 packs in `packMetadata`, 21 in the `packs` map.
2. **Production database** — `IndustryPack` table, **27 packs**, 6 more than the code fallback (superadmin-created via `/api/superadmin/industry-packs`).
3. **Real production data** — `SELECT "businessType", COUNT(*) FROM "Organisation"` to see what businesses actually typed.

The production list is authoritative, because `/api/public/industry-types` and the setup form both read from the DB, not the code. **The code fallback is only used when the DB query throws.**

### 1.1 The 27 live packs

`handyman`, `plumbing`, `electrical`, `cleaning`, `construction`, `retail`, `bookshop`, `hardware`, `pharmacy`, `restaurant`, `auto_repair`, `salon`, `tailoring`, `printing`, `events`, `photography`, `agriculture`, `government`, `office_supplies`, `ngo`, `university`, `medical_lab`, `school`, `industrial`, `education_tvet`, `hospital`, `professional_services`

---

## 2. Finding 1 — Four of ten real businesses get the generic pack

Actual `businessType` values in production, run through the live matcher:

| Business type typed | Matched pack | Correct? |
| --- | --- | --- |
| Bookshop / Stationery | Bookshop / Stationery | ✅ |
| Hardware and paints | Hardware Store | ✅ |
| Handyman / home repair | Handyman / home repair | ✅ |
| Professional Services | Professional Services | ✅ |
| Education supplies | Education / TVET | ⚠️ arguable |
| School / Academy | School / Academy | ✅ |
| **Logistics** | **generalPack** | ❌ |
| **Creative studio** (×2) | **generalPack** | ❌ |
| **Water solutions** | **generalPack** | ❌ |
| **Healthcare** | **generalPack** | ❌ |

**40% of live workspaces are quoting with "Professional service / hour" and "Project deliverable / item".**

"Healthcare" is the most instructive failure: there *are* medical packs (`hospital`, `medical_lab`) but neither name nor keyword contains the plain word "healthcare". The pack exists; the matcher can't reach it.

---

## 3. Finding 2 — The matcher is substring-only and first-wins

`index.ts:65-68`:

```ts
const match = packs.find((pack) => {
  const keywords = Array.isArray(pack.matchKeywords) ? pack.matchKeywords.filter(...) : []
  return [pack.slug, pack.name, ...keywords].some((keyword) => value.includes(keyword.toLowerCase()))
})
```

Two structural problems:

**(a) `value.includes(keyword)` — the typed business type must contain the keyword.** So a keyword "medical" will never match "Healthcare", and "logistics" will never match "Movers and Packers".

**(b) `.find()` returns the first pack in `sortOrder` that matches anything.** With short keywords this produces real misroutes:

| Business type typed | Routed to | Via | Problem |
| --- | --- | --- | --- |
| Event transport | Event Planning | `event` | Transport company given an events pack |
| Construction logistics | Construction & contracting | `construction` | Logistics company given a building pack |
| Medical courier | **generalPack** | — | Falls through entirely |
| Catering equipment supplier | Restaurant / Catering | `cater` | Equipment *supplier* given a restaurant pack |
| Furniture manufacturer | Office / Institutional Supplies | `furniture` | Manufacturer given a supplies-buyer pack |

**(c) No fallback question.** When nothing matches, the user silently gets `generalPack`. They are never told, never asked, and never offered the closest alternative. That is why these gaps went unnoticed.

---

## 4. Finding 3 — The missing industries

Grouped by how much they cost you. The first group is the answer to your question.

### 4.1 Missing entirely — services that quote every day

| Industry | Why it matters | Frequency of quoting |
| --- | --- | --- |
| **Movers and packers** | Quoted per move, per room, per floor, with packing materials and insurance. Very high quote volume in Nairobi. | Very high |
| **Transport and haulage** | Per trip, per tonne, per km, per truck type. Fuel surcharge is a real line. | Very high |
| **Courier and last-mile delivery** | Per parcel, per zone, per weight band. | High |
| **Freight forwarding and clearing** | Per container, per CBM, duty and port charges — and directly adjacent to the cross-border work | High |

### 4.2 Adjacent to an existing pack but not reachable

| Industry | Nearest existing pack | Gap |
| --- | --- | --- |
| Healthcare (general) | `hospital`, `medical_lab` | No keyword matches "healthcare" |
| Water solutions | none | Boreholes, pumps, tanks, treatment — common in Kenya |
| Creative studio | `printing`, `photography` | Design, branding, video — different pricing model entirely |
| Logistics (generic) | none | Umbrella term for all of 4.1 |
| Security services | none | Guarding, alarms, CCTV — recurring contracts |
| Landscaping / gardening | `cleaning` | Different crew, materials, and seasonality |
| Pest control | `cleaning` | Licensed, chemical-based, warranty-driven |
| ICT / IT services | none | Networking, software, support contracts |
| Real estate / property management | none | Rent, management fees, maintenance |
| Tours and travel | none | Packages, per-pax pricing |
| Fitness / gym | none | Memberships, equipment |
| Laundry / dry cleaning | `cleaning` | Per-piece pricing |
| Catering (standalone) | `restaurant` | Events catering prices per head, not per plate |

### 4.3 Not needed as packs

Construction, retail, bookshop, hardware, pharmacy, salon, tailoring, printing, events, photography, agriculture, government, NGO, university, school, hospital, office_supplies, industrial, professional_services, education_tvet, medical_lab, auto_repair, plumbing, electrical, handyman, cleaning — these are covered.

---

## 5. Proposed new packs

Eight packs. Written to the same shape as the existing 21: 5 services each, 2 templates each, reusing `commonTerms`. Prices omitted deliberately — `defaultPrice ?? 0` so the workspace owner sets their own.

### 5.1 `movers` — Movers and Packers

```ts
movers: {
  services: [
    { name: 'Survey and move quote', category: 'Planning & visits', kind: 'SERVICE', description: 'Visit the premises, assess access and volume, and prepare the move plan.', unit: 'visit' },
    { name: 'Packing service', category: 'Packing', kind: 'SERVICE', description: 'Professional packing of household or office goods, per room or area.', unit: 'room' },
    { name: 'Loading and transport', category: 'Transport', kind: 'SERVICE', description: 'Loading, transport, and offloading between the agreed addresses.', unit: 'trip' },
    { name: 'Packing materials', category: 'Materials', kind: 'PRODUCT', description: 'Cartons, wrap, tape, and protective materials supplied for the move.', unit: 'item' },
    { name: 'Unpacking and placement', category: 'Packing', kind: 'SERVICE', description: 'Unpack and place items at the destination as agreed.', unit: 'room' },
  ],
  templates: [
    { name: 'House move', description: 'Quote a residential move with packing and transport.', workflow: 'SITE_VISIT', lineItems: [{ description: 'Survey and move quote', unit: 'visit' }, { description: 'Packing service', unit: 'room' }, { description: 'Loading and transport', unit: 'trip' }, { description: 'Packing materials', unit: 'item' }], defaultNotes: 'The quote assumes the room count, floor level, and access described at survey. Parking or access restrictions at either address may change the transport charge.', defaultTerms: commonTerms },
    { name: 'Office relocation', description: 'Quote a commercial move with out-of-hours loading.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Survey and move quote', unit: 'visit' }, { description: 'Packing service', unit: 'room' }, { description: 'Loading and transport', unit: 'trip' }, { description: 'Unpacking and placement', unit: 'room' }], defaultNotes: 'Weekend or after-hours loading is charged at the rate stated in this quote. IT equipment and safes are quoted separately unless listed.', defaultTerms: commonTerms },
  ],
},
```

### 5.2 `transport` — Transport and Haulage

```ts
transport: {
  services: [
    { name: 'Trip charge', category: 'Transport', kind: 'SERVICE', description: 'Vehicle and driver for the agreed route.', unit: 'trip' },
    { name: 'Tonnage or volume charge', category: 'Transport', kind: 'SERVICE', description: 'Carriage charged by weight or volume carried.', unit: 'tonne' },
    { name: 'Loading and offloading labour', category: 'Handling', kind: 'SERVICE', description: 'Manual loading or offloading at either end.', unit: 'crew' },
    { name: 'Fuel surcharge', category: 'Surcharges', kind: 'SERVICE', description: 'Fuel adjustment applied to the transport charge.', unit: 'trip' },
    { name: 'Waiting time', category: 'Surcharges', kind: 'SERVICE', description: 'Charge for time held beyond the agreed loading window.', unit: 'hour' },
  ],
  templates: [
    { name: 'Single trip', description: 'Quote one movement between two points.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Trip charge', unit: 'trip' }, { description: 'Loading and offloading labour', unit: 'crew' }, { description: 'Fuel surcharge', unit: 'trip' }], defaultNotes: 'The quote assumes unrestricted access at both addresses and loading within the agreed window.', defaultTerms: commonTerms },
    { name: 'Bulk haulage', description: 'Quote carriage by weight with handling.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Tonnage or volume charge', unit: 'tonne' }, { description: 'Loading and offloading labour', unit: 'crew' }, { description: 'Waiting time', unit: 'hour' }], defaultNotes: 'Weight is confirmed at the weighbridge. Charges are based on the greater of declared or actual weight.', defaultTerms: commonTerms },
  ],
},
```

### 5.3 `courier` — Courier and Last-Mile Delivery

```ts
courier: {
  services: [
    { name: 'Same-day delivery', category: 'Delivery', kind: 'SERVICE', description: 'Collection and delivery within the same day, per parcel.', unit: 'parcel' },
    { name: 'Standard delivery', category: 'Delivery', kind: 'SERVICE', description: 'Next-day or scheduled delivery, per parcel.', unit: 'parcel' },
    { name: 'Weight or size surcharge', category: 'Surcharges', kind: 'SERVICE', description: 'Additional charge for parcels above the standard weight or size.', unit: 'parcel' },
    { name: 'Cash-on-delivery handling', category: 'Surcharges', kind: 'SERVICE', description: 'Collection and remittance of payment on delivery.', unit: 'parcel' },
    { name: 'Packaging', category: 'Materials', kind: 'PRODUCT', description: 'Envelopes, boxes, and protective packaging.', unit: 'item' },
  ],
  templates: [
    { name: 'Parcel run', description: 'Quote a batch of same-day deliveries.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Same-day delivery', unit: 'parcel' }, { description: 'Weight or size surcharge', unit: 'parcel' }, { description: 'Packaging', unit: 'item' }], defaultNotes: 'Charges assume deliveries within the stated zones. Addresses outside those zones are requoted.', defaultTerms: commonTerms },
    { name: 'Contract deliveries', description: 'Quote a recurring delivery volume.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Standard delivery', unit: 'parcel' }, { description: 'Weight or size surcharge', unit: 'parcel' }], defaultNotes: 'The quoted rate applies to the agreed monthly volume. Volumes above that may be renegotiated.', defaultTerms: commonTerms },
  ],
},
```

### 5.4 `freight` — Freight Forwarding and Clearing

This one is the natural neighbour of the cross-border plan in `CROSS_BORDER_SOURCING_PLAN.md`.

```ts
freight: {
  services: [
    { name: 'Freight charge', category: 'Freight', kind: 'SERVICE', description: 'Ocean or air freight for the shipment, per container or per chargeable weight.', unit: 'shipment' },
    { name: 'Clearing and documentation', category: 'Clearing', kind: 'SERVICE', description: 'Entry lodgement, duty processing, and release of the shipment.', unit: 'shipment' },
    { name: 'Import duty and taxes', category: 'Statutory', kind: 'SERVICE', description: 'Duty and VAT payable on the shipment, passed through at cost.', unit: 'shipment' },
    { name: 'Port and terminal charges', category: 'Statutory', kind: 'SERVICE', description: 'Terminal handling, storage, and port levies.', unit: 'shipment' },
    { name: 'Inland transport to door', category: 'Transport', kind: 'SERVICE', description: 'Movement from the port or airport to the delivery address.', unit: 'trip' },
  ],
  templates: [
    { name: 'Container import', description: 'Quote a full import from port to door.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Freight charge', unit: 'shipment' }, { description: 'Clearing and documentation', unit: 'shipment' }, { description: 'Import duty and taxes', unit: 'shipment' }, { description: 'Port and terminal charges', unit: 'shipment' }, { description: 'Inland transport to door', unit: 'trip' }], defaultNotes: 'Duty and VAT are estimated at the rates in force on the quote date and are passed through at cost. The final figure is confirmed on entry.', defaultTerms: commonTerms },
    { name: 'Airfreight express', description: 'Quote an urgent air shipment.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Freight charge', unit: 'shipment' }, { description: 'Clearing and documentation', unit: 'shipment' }, { description: 'Inland transport to door', unit: 'trip' }], defaultNotes: 'Airfreight is charged on chargeable weight, being the greater of actual or volumetric weight.', defaultTerms: commonTerms },
  ],
},
```

### 5.5 `healthcare` — Healthcare Providers

Fills the "Healthcare" hole without disturbing `hospital` or `medical_lab`.

```ts
healthcare: {
  services: [
    { name: 'Consultation', category: 'Clinical services', kind: 'SERVICE', description: 'Professional consultation with the patient.', unit: 'session' },
    { name: 'Procedure or treatment', category: 'Clinical services', kind: 'SERVICE', description: 'The agreed procedure or course of treatment.', unit: 'procedure' },
    { name: 'Diagnostics and tests', category: 'Diagnostics', kind: 'SERVICE', description: 'Laboratory or imaging investigations included in the plan.', unit: 'test' },
    { name: 'Medication and consumables', category: 'Materials', kind: 'PRODUCT', description: 'Medicines and consumables supplied as part of the treatment.', unit: 'item' },
    { name: 'Home or outreach visit', category: 'Outreach', kind: 'SERVICE', description: 'Attendance at the patient’s home or an outreach site.', unit: 'visit' },
  ],
  templates: [
    { name: 'Outpatient episode', description: 'Quote a consultation with investigations and medication.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Consultation', unit: 'session' }, { description: 'Diagnostics and tests', unit: 'test' }, { description: 'Medication and consumables', unit: 'item' }], defaultNotes: 'This quote covers the items listed. Further investigations or treatment will be quoted before they proceed.', defaultTerms: commonTerms },
    { name: 'Home care visit', description: 'Quote a home visit with treatment.', workflow: 'SITE_VISIT', lineItems: [{ description: 'Home or outreach visit', unit: 'visit' }, { description: 'Procedure or treatment', unit: 'procedure' }, { description: 'Medication and consumables', unit: 'item' }], defaultNotes: 'Travel is included within the stated area. Visits outside it are quoted separately.', defaultTerms: commonTerms },
  ],
},
```

### 5.6 `water` — Water Solutions

Boreholes, pumps, tanks, and treatment — high-value quotes in Kenya.

```ts
water: {
  services: [
    { name: 'Site survey and hydrogeological assessment', category: 'Planning & visits', kind: 'SERVICE', description: 'Assess the site and recommend a water solution.', unit: 'visit' },
    { name: 'Drilling and installation', category: 'Installation', kind: 'SERVICE', description: 'Drilling, casing, and installation of the water system.', unit: 'job' },
    { name: 'Pumps and equipment', category: 'Equipment', kind: 'PRODUCT', description: 'Pumps, tanks, and fittings supplied for the installation.', unit: 'item' },
    { name: 'Water treatment and testing', category: 'Treatment', kind: 'SERVICE', description: 'Treatment installation and water quality testing.', unit: 'job' },
    { name: 'Service and maintenance', category: 'Maintenance', kind: 'SERVICE', description: 'Scheduled servicing of the installed system.', unit: 'visit' },
  ],
  templates: [
    { name: 'Borehole installation', description: 'Quote survey, drilling, and equipment.', workflow: 'SITE_VISIT', lineItems: [{ description: 'Site survey and hydrogeological assessment', unit: 'visit' }, { description: 'Drilling and installation', unit: 'job' }, { description: 'Pumps and equipment', unit: 'item' }, { description: 'Water treatment and testing', unit: 'job' }], defaultNotes: 'Drilling depth is estimated from the survey. Actual depth and ground conditions encountered may change the final cost.', defaultTerms: commonTerms },
    { name: 'System servicing', description: 'Quote scheduled maintenance.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Service and maintenance', unit: 'visit' }, { description: 'Pumps and equipment', unit: 'item' }], defaultNotes: 'Parts are quoted separately when replacement is required.', defaultTerms: commonTerms },
  ],
},
```

### 5.7 `creative` — Creative and Design Studio

Fills "Creative studio" (2 live workspaces).

```ts
creative: {
  services: [
    { name: 'Discovery and creative brief', category: 'Planning', kind: 'SERVICE', description: 'Workshop the brief and agree the creative direction.', unit: 'session' },
    { name: 'Design concept', category: 'Design', kind: 'SERVICE', description: 'Develop and present the agreed design concepts.', unit: 'concept' },
    { name: 'Production artwork', category: 'Design', kind: 'SERVICE', description: 'Finalise artwork ready for print or publishing.', unit: 'item' },
    { name: 'Content production', category: 'Production', kind: 'SERVICE', description: 'Photography, video, or copy produced for the campaign.', unit: 'item' },
    { name: 'Revisions', category: 'Design', kind: 'SERVICE', description: 'Additional revision rounds beyond those included.', unit: 'round' },
  ],
  templates: [
    { name: 'Brand identity', description: 'Quote discovery, concepts, and artwork.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Discovery and creative brief', unit: 'session' }, { description: 'Design concept', unit: 'concept' }, { description: 'Production artwork', unit: 'item' }], defaultNotes: 'Two concept directions and two revision rounds are included. Further rounds are charged at the rate in this quote.', defaultTerms: commonTerms },
    { name: 'Campaign content', description: 'Quote content production for a campaign.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Discovery and creative brief', unit: 'session' }, { description: 'Content production', unit: 'item' }, { description: 'Revisions', unit: 'round' }], defaultNotes: 'Usage rights cover the agreed media and period. Extended usage is licensed separately.', defaultTerms: commonTerms },
  ],
},
```

### 5.8 `security` — Security Services

Recurring guarding contracts are a large Kenyan market.

```ts
security: {
  services: [
    { name: 'Guarding (day shift)', category: 'Manpower', kind: 'SERVICE', description: 'Trained guard on site for the agreed day shift.', unit: 'shift' },
    { name: 'Guarding (night shift)', category: 'Manpower', kind: 'SERVICE', description: 'Trained guard on site for the agreed night shift.', unit: 'shift' },
    { name: 'Alarm or CCTV installation', category: 'Systems', kind: 'SERVICE', description: 'Supply and install the agreed security system.', unit: 'job' },
    { name: 'Monitoring subscription', category: 'Systems', kind: 'SERVICE', description: 'Alarm monitoring and response for the agreed period.', unit: 'month' },
    { name: 'Equipment and fittings', category: 'Equipment', kind: 'PRODUCT', description: 'Cameras, sensors, and fittings supplied for the installation.', unit: 'item' },
  ],
  templates: [
    { name: 'Guarding contract', description: 'Quote a recurring guarding deployment.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Guarding (day shift)', unit: 'shift' }, { description: 'Guarding (night shift)', unit: 'shift' }], defaultNotes: 'Rates assume the guard count and shift pattern stated. Public holiday cover is charged at the stated rate.', defaultTerms: commonTerms },
    { name: 'System installation', description: 'Quote an installation with monitoring.', workflow: 'SITE_VISIT', lineItems: [{ description: 'Alarm or CCTV installation', unit: 'job' }, { description: 'Equipment and fittings', unit: 'item' }, { description: 'Monitoring subscription', unit: 'month' }], defaultNotes: 'The installation assumes the site layout described at survey. Additional cabling is quoted separately.', defaultTerms: commonTerms },
  ],
},
```

---

## 6. The matcher fix (this matters more than the packs)

Adding packs without fixing the matcher leaves the same silent failure for the next industry. Three changes to `index.ts:55-76`:

### 6.1 Match on both directions

```ts
// Today: value.includes(keyword) — "Healthcare" can never match "medical".
// Both directions, so "healthcare" finds a keyword containing it and vice versa.
const keywordMatches = (value: string, keyword: string) =>
  value.includes(keyword) || keyword.includes(value)
```

Guard it: only allow `keyword.includes(value)` when `value.length >= 4`, otherwise a typo like "a" matches everything.

### 6.2 Score instead of first-wins

```ts
// Today .find() takes the first pack in sortOrder that matches anything, so
// "Event transport" becomes Event Planning because "event" comes first.
// Score each pack and take the best, breaking ties by longest keyword.
```

Rank: exact slug or name match (100) > full keyword equality (80) > keyword contained in value (60) > value contained in keyword (40). Tie-break on the longer matched keyword, so "transport" beats "event".

### 6.3 Never silently fall back

When nothing scores, return `null` and let the setup form show a **"We don't have a pack for this yet — pick the closest"** chooser, with the three highest-scoring partial matches offered. That turns a silent gap into a data point you can act on, and the superadmin already has a pack-creation route to fill it.

### 6.4 Add missing keywords to existing packs

Cheap, immediate wins without new packs:

| Pack | Add keywords |
| --- | --- |
| `hospital` | `healthcare`, `health care`, `health`, `clinic`, `dispensary` |
| `professional_services` | `consultancy`, `audit`, `bookkeeping` |
| `cleaning` | `janitorial`, `fumigation`, `pest control`, `landscaping`, `gardening`, `laundry` |
| `construction` | `civil works`, `roadworks`, `plumbing` (currently loses to `plumbing` only by order) |
| `industrial` | `fabrication`, `welding`, `engineering works` |
| `agriculture` | `horticulture`, `dairy`, `poultry`, `irrigation` |
| `retail` | `supermarket`, `minimart`, `duka`, `shop` |

---

## 7. Implementation order

1. **Matcher fix first** (§6.1–6.3) — without it, new packs are a lottery. Covered by new tests.
2. **Keywords on existing packs** (§6.4) — pure data, no code, immediate benefit to live workspaces.
3. **`movers`, `transport`, `courier`** — highest quote volume, clearest scope.
4. **`freight`, `healthcare`, `water`, `creative`, `security`** — fills the observed production holes.

Deployment note: packs live in the DB, so the seeding path is `api/src/seed-industry-packs.ts`, which uses `upsert` with `update: {}`. **That means it will not update keywords on packs that already exist.** Keyword changes must go through the superadmin pack editor or a targeted migration, not the seed script.

---

## 8. Tests to add

`api/tests/industry-packs.test.ts` (does not currently exist):

1. `Healthcare` → `healthcare`, not `generalPack`
2. `Movers and Packers` → `movers`
3. `Transport` → `transport`
4. `Logistics` → `transport` or `freight`, not `generalPack`
5. `Event transport` → `transport`, **not** `events` (the collision case)
6. `Construction logistics` → `transport`, not `construction`
7. `Medical courier` → `courier` or `medical_lab`, not `generalPack`
8. `Water solutions` → `water`
9. `Creative studio` → `creative`
10. Exact slug match beats a substring match
11. Longer keyword beats shorter keyword on equal footing
12. A single-character business type does not match everything
13. No match returns `null`, not `generalPack`, from the resolver
14. Every slug in `packMetadata` has an entry in `packs` (guards against a future mismatch — this is the bug class that produced the current silent fallbacks)

---

## 9. One question for you

Should **`freight`** ship as an ordinary pack, or as the cross-border lane in `CROSS_BORDER_SOURCING_PLAN.md`? They overlap: both deal with duty, port charges, and inland transport. My view: ship it as an ordinary pack now — freight forwarders need to quote *something* today — and let the cross-border plan add the landed-cost engine behind it later. The pack's `Import duty and taxes` line is exactly where the `DutyRate` lookup will eventually plug in.
