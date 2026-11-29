# iQuote 2.0 — AI and Document Intelligence Architecture

> **Status:** Planning document. No code has been changed.
> **Source:** `api/src/ai-quote.ts` (fully read), audit reports, expansion readiness assessment.

---

## Existing AI Work — What Must Not Be Replaced

`api/src/ai-quote.ts` contains production-quality code that solves the most dangerous problem in AI-assisted quoting: **price hallucination**. The design principles are:

1. The AI model **never invents prices**. It can only use prices from (a) the business's own ServiceItem catalogue, or (b) a price the user explicitly stated in their text.
2. `PROPOSE_QUOTE_TOOL` — the Anthropic Messages API tool definition — forces the model to declare a `priceSource` for each line: `"catalogue"`, `"user"`, or `"unknown"`.
3. `validateProposal()` — a pure function (no network, no DB) — rejects any price that claims `"user"` source but doesn't appear as a number in the original text (`priceAppearsInText()`).
4. Lines with no trustworthy price get `needsPrice = true` and `unitPrice = 0` — they are flagged for the user to fill in, never silently given an invented value.

**This architecture must extend into the new flows. It must not be replaced by a simpler prompt-and-parse approach.**

Relevant constants:
- `MAX_LINES = 40` — max quote lines per AI call.
- `MAX_INPUT_CHARS = 2000` — max characters passed to the AI (cost control + prompt injection prevention).
- `cleanText()`, `cleanStringList()` — sanitise all AI string output before it reaches the DB.

---

## Phase 1.2 — AI Quote Drafting (Text Input)

### Architecture

```
User text input (≤2000 chars)
        ↓
POST /api/quotes/ai-draft
        ↓
1. Load ServiceItem catalogue for org (CatalogueItem[])
2. Build ValidationContext { userText, catalogue, defaultTaxRate }
3. Call Anthropic Messages API:
   - model: claude-3-5-haiku-20241022 (cost-effective for structured extraction)
   - messages: [{ role: "user", content: userText }]
   - tools: [PROPOSE_QUOTE_TOOL]
   - tool_choice: { type: "tool", name: "propose_quote" }
4. Extract tool_use block from response
5. validateProposal(toolInput, context) → ProposalResult
6. Store AiDraftLog { userText, rawResponse, validatedOk, tokensUsed }
7. Return ProposalResult to frontend
```

### AI Provider Selection

**Recommendation: Anthropic Claude (approved pending PO-5 sign-off)**

The existing `PROPOSE_QUOTE_TOOL` is already written in Anthropic Messages API format (`input_schema`). This is the decisive reason to use Anthropic: converting to OpenAI function-calling format would require rewriting the tool schema. Haiku-class models are cost-effective (~$0.001–0.003 per draft).

**Model identifier:** Configured via `ANTHROPIC_MODEL` environment variable. Do **not** hardcode a model name in any source file or planning document. The identifier `claude-3-5-haiku-20241022` is the current reference but will be stale before Phase 1.2 ships. At Phase 1.2 build time, re-benchmark `validateProposal()` behaviour against whatever model is current.

**OpenAI contingency:** If Anthropic API is unavailable, OpenAI `gpt-4o-mini` is the nearest equivalent but requires rewriting the tool schema. Flag to product owner.

**New environment variables:**
```
ANTHROPIC_API_KEY=...
ANTHROPIC_MODEL=claude-3-5-haiku-20241022  # update to current model at build time
```
Add both to `.env.prod.example` and document in README.

### Cost Management

AI draft usage is enforced through the existing `PLAN_ENTITLEMENTS` system — not a separate hardcoded map. Add two keys to `Entitlements` in `plans.ts`:

- `aiDraft: boolean` — feature gate
- `aiDraftsPerMonth: number` — monthly quota (`GROWTH: 100`, `TEAM: 500`, `STARTER: 0`)

Use the existing `quotaState()` and `startOfMonthEAT()` helpers. Counter stored in `Subscription.aiDraftUsedThisMonth` and `Subscription.aiDraftMonthStart` (already in the database design).

```typescript
// In POST /api/quotes/ai-draft:
const ent = entitlementsFor(subscription)
if (!featureAllowed(ent, 'aiDraft')) {
  return res.status(403).json({ message: featureUnavailableMessage('aiDraft', 'AI quote drafting'), code: PLAN_FEATURE_CODE })
}
const monthStart = startOfMonthEAT()
if (sub.aiDraftMonthStart && sub.aiDraftMonthStart < monthStart) {
  // Reset monthly counter
  await prisma.subscription.update({
    where: { organisationId },
    data: { aiDraftUsedThisMonth: 0, aiDraftMonthStart: monthStart }
  })
  sub.aiDraftUsedThisMonth = 0
}
const { allowed, remaining } = quotaState(sub.aiDraftUsedThisMonth, ent.aiDraftsPerMonth)
if (!allowed) {
  return res.status(403).json({ message: 'Monthly AI draft limit reached. Upgrade for more.', code: PLAN_LIMIT_CODE })
}
// ... run AI call ...
await prisma.subscription.update({ where: { organisationId }, data: { aiDraftUsedThisMonth: { increment: 1 } } })
```

Superadmin monitoring: `GET /api/superadmin/stats` to include AI draft usage per month (sum of `aiDraftUsedThisMonth` across all orgs). Alert threshold: >1,000 AI drafts/day platform-wide (unusual spike).

### PROPOSE_QUOTE_TOOL Extension

The existing tool schema in `ai-quote.ts` requires no changes for text-input drafting. The only addition is the API call wrapper. The validator (`validateProposal`) is called unchanged.

```typescript
// New file: api/src/routes/ai.ts
import { PROPOSE_QUOTE_TOOL, validateProposal, MAX_INPUT_CHARS } from '../ai-quote.js'
import Anthropic from '@anthropic-ai/sdk'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

router.post('/api/quotes/ai-draft', requireAuth, async (req, res) => {
  // 1. Plan gate
  const ent = await getEntitlements(organisationId)
  if (!featureAllowed(ent, 'aiDraft')) {
    return res.status(403).json({ message: featureUnavailableMessage('aiDraft', 'AI quote drafting'), code: PLAN_FEATURE_CODE })
  }
  
  // 2. Input validation
  const userText = typeof req.body.text === 'string' ? req.body.text.trim().slice(0, MAX_INPUT_CHARS) : null
  if (!userText) return res.status(400).json({ message: 'Text is required.' })
  
  // 3. Load catalogue
  const catalogueItems = await prisma.serviceItem.findMany({
    where: { organisationId, active: true },
    select: { id: true, name: true, unit: true, defaultPrice: true, defaultTaxRate: true }
  })
  const catalogue = catalogueItems.map(item => ({
    id: item.id,
    name: item.name,
    unit: item.unit,
    defaultPrice: Number(item.defaultPrice),
    defaultTaxRate: item.defaultTaxRate ? Number(item.defaultTaxRate) : null
  }))
  
  // 4. AI call
  const response = await anthropic.messages.create({
    model: 'claude-3-5-haiku-20241022',
    max_tokens: 2000,
    tools: [PROPOSE_QUOTE_TOOL],
    tool_choice: { type: 'tool', name: 'propose_quote' },
    messages: [{ role: 'user', content: userText }]
  })
  
  // 5. Extract tool use block
  const toolBlock = response.content.find(b => b.type === 'tool_use')
  if (!toolBlock || toolBlock.type !== 'tool_use') {
    return res.status(500).json({ message: 'AI did not return a usable result. Please try again.' })
  }
  
  // 6. Validate (never trust raw AI output)
  const context = { userText, catalogue, defaultTaxRate: Number(org.defaultTaxRate ?? 16) }
  const result = validateProposal(toolBlock.input, context)
  
  // 7. Log
  await prisma.aiDraftLog.create({
    data: {
      organisationId,
      userId: user.id,
      userText,
      rawResponse: response as unknown as Prisma.InputJsonValue,
      validatedOk: result.ok,
      tokensUsed: response.usage.input_tokens + response.usage.output_tokens,
      model: 'claude-3-5-haiku-20241022'
    }
  })
  
  return res.json(result)
})
```

---

## Phase 1.3 — Snap to Quote — Document Input

### Upload Pipeline

```
Client uploads file (image/PDF/Excel ≤10MB)
        ↓
POST /api/quotes/document-draft (multipart/form-data)
        ↓
1. File type detection (magic bytes; not MIME from client)
2. Route to extraction method:
   ├── JPEG/PNG/WEBP/GIF → OCR Service
   ├── PDF → PDF text extraction first; if fails → OCR Service
   └── XLSX/XLS → Excel parser (xlsx library)
        ↓
3. Extracted text (or structured rows for Excel)
        ↓
4. Human review panel (frontend shows extracted text; user can edit)
        ↓
5. User confirms → reuse POST /api/quotes/ai-draft pipeline
        ↓
6. ProposalResult returned to frontend
        ↓
7. Temporary file deleted (24-hour TTL cleanup task)
```

### Supported File Types

| Type | MIME | Method | Library |
|---|---|---|---|
| JPEG | image/jpeg | OCR | AWS Textract |
| PNG | image/png | OCR | AWS Textract |
| WEBP | image/webp | OCR | AWS Textract |
| PDF (text-based) | application/pdf | PDF text extraction | `pdf-parse` or `pdfjs-dist` |
| PDF (scanned) | application/pdf | OCR | AWS Textract (analyzeDocument) |
| Excel (.xlsx) | application/vnd.openxmlformats-officedocument.spreadsheetml.sheet | Structured parse | `xlsx` |
| Excel (.xls) | application/vnd.ms-excel | Structured parse | `xlsx` |

**Not supported (explicitly rejected):**
- SVG (security risk; existing pattern rejects SVG for logo uploads).
- DOCX (too complex for Phase 1; add in Phase 2).
- Video/audio (out of scope).

### OCR Provider Evaluation

| Provider | Handwriting | Tables | Languages | Pricing (per page) | Setup |
|---|---|---|---|---|---|
| **AWS Textract** | Good | Excellent | English, Arabic | ~$0.0015 | S3 bucket required |
| **Google Cloud Vision** | Excellent | Good | 50+ languages | ~$0.0015 | GCP project required |
| **Azure Form Recognizer** | Good | Excellent | 50+ languages | ~$0.0010 | Azure subscription |
| **Tesseract.js** | Poor | Poor | Multiple | Free (compute cost) | No external service |

**Recommendation: AWS Textract** for the following reasons:
1. Superior table detection (Kenyan purchase orders often use table format).
2. DETECT_DOCUMENT_TEXT API handles both typed and handwritten text well.
3. No separate GCP/Azure account needed if the deployment ever migrates to AWS infrastructure.
4. Pricing is comparable to alternatives.
5. Existing Node.js SDK (`@aws-sdk/client-textract`) is well-maintained.

**Fallback:** If Textract is unavailable or quota exceeded, return a 503 with guidance to retry or type the text manually. Never block the quote creation workflow entirely.

**New environment variables:**
```
AWS_REGION=af-south-1
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
AWS_TEXTRACT_BUCKET=iquote-document-uploads  # Temporary S3 bucket (not for permanent storage)
```

### OCR Service Abstraction

```typescript
// api/src/ocr-service.ts
export interface OcrResult {
  text: string
  confidence: number          // 0–1 overall confidence
  lowConfidenceWords: string[] // words flagged as uncertain
  pages: number
}

export interface OcrService {
  extractText(fileBuffer: Buffer, mimeType: string): Promise<OcrResult>
}

// Implementation: TextractOcrService
// Alternative: GoogleVisionOcrService (implements OcrService; swap in without changing callers)
```

### Document Intake Pipeline

```typescript
// api/src/document-intake.ts
export async function extractTextFromDocument(
  fileBuffer: Buffer,
  mimeType: string,
  filename: string
): Promise<{ text: string; confidence: number; method: string }> {
  
  if (mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      mimeType === 'application/vnd.ms-excel') {
    return extractFromExcel(fileBuffer)
  }
  
  if (mimeType === 'application/pdf') {
    // Try text extraction first (fast, free)
    const textResult = await extractTextFromPdf(fileBuffer)
    if (textResult.text.length > 50) return { ...textResult, method: 'pdf-text' }
    // Fall back to OCR for scanned PDFs
  }
  
  // Image or scanned PDF → OCR
  return extractWithOcr(fileBuffer, mimeType)
}
```

### Excel Parsing

```typescript
import * as XLSX from 'xlsx'

function extractFromExcel(buffer: Buffer): { text: string; confidence: number; method: string } {
  const workbook = XLSX.read(buffer, { type: 'buffer' })
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  const rows: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
  
  // Convert to text the AI can parse
  const text = rows
    .filter(row => row.some(cell => String(cell).trim() !== ''))
    .map(row => row.map(cell => String(cell).trim()).join('\t'))
    .join('\n')
  
  return { text: text.slice(0, MAX_INPUT_CHARS), confidence: 1.0, method: 'excel' }
}
```

### Confidence Scoring

After OCR, confidence is calculated from Textract's per-word confidence scores:

```typescript
function calculateConfidence(blocks: TextractBlock[]): { overall: number; lowConfidenceWords: string[] } {
  const wordBlocks = blocks.filter(b => b.BlockType === 'WORD')
  if (wordBlocks.length === 0) return { overall: 0, lowConfidenceWords: [] }
  
  const lowThreshold = 0.80  // Words below 80% confidence flagged for review
  const lowConfidenceWords = wordBlocks
    .filter(b => (b.Confidence ?? 0) < lowThreshold * 100)
    .map(b => b.Text ?? '')
    .filter(Boolean)
  
  const overall = wordBlocks.reduce((sum, b) => sum + (b.Confidence ?? 0), 0) / wordBlocks.length / 100
  
  return { overall, lowConfidenceWords }
}
```

### Human Review UI

After OCR extraction, the frontend shows a review panel before the AI step:

```
📄 Extracted text from "school_supplies.jpg"
Confidence: 87%  ⚠️ 3 words flagged for review

─────────────────────────────────────────────────
10 reams A4 paper 500 sheets - KES 1800 each
20 Black pens Bic - KES 55 each
5 Geometry sets - KES [???]  ← flagged word
3 Scientific calculators - KES 2500
─────────────────────────────────────────────────
[Edit text] [Extract quote items →]
```

User can edit the extracted text directly before submitting. The edited text replaces the OCR output for the AI step.

### File Storage and Security

**Temporary storage approach:**
1. Upload saved to `/app/uploads/temp/{uuid}-{originalFilename}` (existing uploads volume).
2. 24-hour TTL cleanup: a background task (like the trial expiry sweep) deletes temp files older than 24 hours.
3. Files are not permanently stored. Only the extracted text and AI log are retained.

**Security:**
- File size limit: 10MB (existing multer pattern for logo upload; same limit).
- Allowed MIME types enforced by magic bytes, not client-declared MIME.
- No files served from the temp directory (private; no static serving route for temp uploads).
- File IDs are UUIDs; not guessable by enumeration.

**Future:** When document intake volume grows, move to a proper object store (AWS S3 or similar) with presigned URLs and lifecycle policies. The local volume approach is adequate for Phase 1.

### Error Handling

| Error | Response |
|---|---|
| File too large | 413 `{ message: "File must be under 10MB." }` |
| Unsupported file type | 415 `{ message: "Supported types: JPEG, PNG, WEBP, PDF, Excel." }` |
| OCR API unavailable | 503 `{ message: "Document processing is temporarily unavailable. Please type your items manually." }` |
| OCR extracts < 20 words | 422 `{ message: "Could not extract enough text from this document. Try a clearer image or type the items manually." }` |
| AI API unavailable | 503 `{ message: "AI drafting is temporarily unavailable. Please try again." }` |
| Validation returns `ok: false` | 422 `{ message: validationResult.message }` |

### Cost Management

Monthly cost estimates for 100 document uploads (10% of projected usage):
- Textract: 100 × $0.0015 = $0.15
- Claude Haiku (after OCR text → AI step): 100 × $0.002 = $0.20
- Total: ~$0.35 for 100 documents

At 10,000 uploads/month: ~$35. This is acceptable at scale. Monitor via:
- `AiDraftLog` table: `SELECT COUNT(*), SUM("tokensUsed") FROM "AiDraftLog" WHERE "createdAt" > ...`
- AWS Textract CloudWatch metrics.
- Alert if monthly Textract costs exceed $50 (configurable via AWS Budget Alert).

---

## Existing `ai-quote.ts` Integration Map

```
api/src/ai-quote.ts
├── PROPOSE_QUOTE_TOOL → used as-is in POST /api/quotes/ai-draft
├── validateProposal() → used as-is; ALL AI output goes through this
├── priceAppearsInText() → used by validateProposal; not called directly
├── numbersInText() → used by priceAppearsInText; not called directly
├── MAX_INPUT_CHARS → enforced at endpoint (text truncated before AI call)
├── MAX_LINES → enforced inside validateProposal
└── cleanText(), cleanStringList() → called inside validateProposal; sanitise all AI strings

NOT CHANGED:
- The validation logic (the whole point of the Phase 1 AI work)
- The tool schema (Anthropic format; matched to Haiku model)
- The price-source enforcement rules

EXTENDED:
- The endpoint that calls validateProposal (new: routes/ai.ts)
- The input source (new: document intake adds an OCR step before the existing AI call)
- The logging (new: AiDraftLog model captures raw AI response for debugging)
```

---

## Testing Strategy for AI Components

### Unit Tests (no AI API calls, no DB)

```typescript
// api/tests/ai-quote.test.ts (exists; extend with new cases)

// Existing tests cover: price hallucination, missing description, quantity validation.
// New cases to add:
// 1. Excel extraction produces parseable text
// 2. OCR confidence < 0.5 returns lowConfidenceWords correctly
// 3. Document intake routes JPEG → OCR, XLSX → Excel parser
// 4. validateProposal with catalogue match uses catalogue price (not user text price)
// 5. validateProposal with long line list (> MAX_LINES): truncated, not errored
```

### Integration Tests (mocked AI API)

```typescript
// api/tests/ai-draft.test.ts (new)
// Mock Anthropic SDK responses to avoid live API calls in CI
// Test: POST /api/quotes/ai-draft with mocked PROPOSE_QUOTE_TOOL response
// Test: Starter plan → 403
// Test: Growth plan → 200 with valid result
// Test: Input over MAX_INPUT_CHARS → truncated (not errored)
// Test: AiDraftLog row created after successful draft
```

### Sample Document Tests

A directory `api/tests/fixtures/documents/` should contain:
- `handwritten_shopping_list.jpg` — blurry photo of a handwritten list (Kenyan context).
- `printed_rfq.pdf` — printed PDF RFQ from a supplier.
- `school_supplies.xlsx` — Excel spreadsheet with item/quantity/price columns.
- `empty.jpg` — blank image (should return 422).

These fixtures are used in manual testing and in a separate `npm run test:ocr` script (not in CI by default due to external API cost).

### Accuracy Tracking

Over time, track:
- Percentage of AI drafts that the user accepts without editing (`needsPrice = false` for all lines).
- Percentage of OCR extractions above 90% confidence.
- Average lines per AI draft.

This data comes from `AiDraftLog` and can be shown in the superadmin operations dashboard.

