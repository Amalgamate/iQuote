import * as XLSX from 'xlsx'
import sharp from 'sharp'
import { extractTextFromBuffer } from './ocr-service.js'

export class DocumentIntakeError extends Error {
  constructor(message: string, readonly code: 'UNSUPPORTED_TYPE' | 'NOT_ENOUGH_TEXT' | 'OCR_UNAVAILABLE' | 'EXTRACTION_FAILED') {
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

function countWords(text: string) {
  return text.match(/[\p{L}\p{N}][\p{L}\p{N}'/-]*/gu)?.length ?? 0
}

/** Extracts readable text from supported images, PDFs, spreadsheets, or CSV files. */
export async function extractTextFromDocument(buffer: Buffer, mimeType: string, originalName: string): Promise<string> {
  const extension = originalName.toLowerCase().match(/\.[^.]+$/)?.[0] ?? ''
  let extracted = ''
  try {
    if (mimeType.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.webp'].includes(extension)) {
      const sourceType = mimeType.startsWith('image/') ? mimeType : ({ '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' } as Record<string, string>)[extension]
      const imageBuffer = sourceType === 'image/webp' ? await sharp(buffer).png().toBuffer() : buffer
      const imageType = sourceType === 'image/webp' ? 'image/png' : sourceType
      extracted = await extractTextFromBuffer(imageBuffer, imageType)
    } else if (mimeType === 'application/pdf' || extension === '.pdf') {
      extracted = await extractTextFromBuffer(buffer, 'application/pdf')
    } else if (['.xlsx', '.xls'].includes(extension)) {
      extracted = excelText(buffer)
    } else if (extension === '.csv' || ['text/csv', 'application/csv'].includes(mimeType)) {
      extracted = buffer.toString('utf8').replace(/^\uFEFF/, '')
    } else {
      throw new DocumentIntakeError('This file type is not supported.', 'UNSUPPORTED_TYPE')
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

  const normalized = extracted.replace(/\r/g, '').replace(/[\t ]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
  // Short lists (for example a small booklist or a few quote lines) are still
  // useful to the quote assistant. Let the model ask for missing detail.
  if (countWords(normalized) < 3) throw new DocumentIntakeError('Could not extract enough text from document', 'NOT_ENOUGH_TEXT')
  return normalized
}

export function documentWordCount(text: string) {
  return countWords(text)
}
