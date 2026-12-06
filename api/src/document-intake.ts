import * as XLSX from 'xlsx'
import sharp from 'sharp'
import { extractTextFromBuffer, ocrEnvironmentStatus } from './ocr-service.js'
import { countWords, extractTextLocally } from './local-extract.js'

export class DocumentIntakeError extends Error {
  constructor(message: string, readonly code: 'UNSUPPORTED_TYPE' | 'NOT_ENOUGH_TEXT' | 'OCR_UNAVAILABLE' | 'EXTRACTION_FAILED' | 'SCANNED_PDF') {
    super(message)
    this.name = 'DocumentIntakeError'
  }
}

function excelText(buffer: Buffer) {
  const workbook = XLSX.read(buffer, { type: 'buffer', raw: false, cellDates: false })
  return workbook.SheetNames.map((sheetName) => {
    const sheet = workbook.Sheets[sheetName]
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, blankrows: false })
    return [`Sheet: ${sheetName}`, ...rows.map((row) => row.map((cell) => String(cell ?? '').trim()).filter(Boolean).join(' | ')).filter(Boolean)].join('\n')
  }).join('\n\n')
}

/**
 * True when the self-hosted OCR engine is usable. Cached inside ocr-service, so
 * this is cheap enough to call on each intake.
 */
export async function ocrConfigured(): Promise<boolean> {
  const status = await ocrEnvironmentStatus()
  return status.configured
}

function normalizeText(extracted: string) {
  return extracted.replace(/\r/g, '').replace(/[\t ]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
}

/**
 * Extracts readable text from supported images, PDFs, spreadsheets, or CSV files.
 *
 * Order of attack:
 *   1. Local extraction (PDF text layer, spreadsheet, CSV) — no credentials.
 *   2. Textract, only when it is configured — covers photos and scanned PDFs.
 *   3. A clear, actionable error rather than a silent empty result.
 */
export async function extractTextFromDocument(buffer: Buffer, mimeType: string, originalName: string): Promise<string> {
  const extension = originalName.toLowerCase().match(/\.[^.]+$/)?.[0] ?? ''
  const isImage = mimeType.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.webp'].includes(extension)
  const isPdf = mimeType === 'application/pdf' || extension === '.pdf'

  let extracted = ''

  if (!isImage) {
    // PDFs, spreadsheets and CSV almost always carry their own text. Try that
    // first: it is faster, free, and works on a box with no AWS account.
    const local = await extractTextLocally(buffer, mimeType, originalName)
    if (local.ok) {
      extracted = local.text
    } else if (!isPdf) {
      // A broken spreadsheet is a real error; a scanned PDF may still be read
      // by Textract, so fall through for that case only.
      throw new DocumentIntakeError(local.message, local.code === 'EMPTY' ? 'NOT_ENOUGH_TEXT' : 'UNSUPPORTED_TYPE')
    }
  }

  if (!extracted.trim()) {
    if (!(await ocrConfigured())) {
      if (isImage) {
        throw new DocumentIntakeError(
          'Reading text from a photo is not switched on yet. Type or paste the list instead — it is just as fast.',
          'OCR_UNAVAILABLE',
        )
      }
      throw new DocumentIntakeError(
        'This PDF has no readable text (it looks like a scan), and the document-reading service is not switched on. Type or paste the list instead.',
        'SCANNED_PDF',
      )
    }
    try {
      if (isImage) {
        const sourceType = mimeType.startsWith('image/')
          ? mimeType
          : ({ '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' } as Record<string, string>)[extension]
        const imageBuffer = sourceType === 'image/webp' ? await sharp(buffer).png().toBuffer() : buffer
        const imageType = sourceType === 'image/webp' ? 'image/png' : sourceType
        extracted = await extractTextFromBuffer(imageBuffer, imageType)
      } else {
        extracted = await extractTextFromBuffer(buffer, 'application/pdf')
      }
    } catch (error) {
      if (error instanceof DocumentIntakeError) throw error
      if (error instanceof Error && 'code' in error && error.code === 'NOT_CONFIGURED') {
        throw new DocumentIntakeError(error.message, 'OCR_UNAVAILABLE')
      }
      if (error instanceof Error && 'code' in error && ['FAILED', 'TIMEOUT'].includes(String(error.code))) {
        throw new DocumentIntakeError(error.message, 'EXTRACTION_FAILED')
      }
      throw new DocumentIntakeError('Could not extract text from this document. Check the file and try again.', 'EXTRACTION_FAILED')
    }
  }

  const normalized = normalizeText(extracted)
  // Short lists (a small booklist, a handful of quote lines) are still useful.
  if (countWords(normalized) < 3) throw new DocumentIntakeError('Could not extract enough text from document', 'NOT_ENOUGH_TEXT')
  return normalized
}

export function documentWordCount(text: string) {
  return countWords(text)
}
