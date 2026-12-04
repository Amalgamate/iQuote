// Local, dependency-light document text extraction.
//
// Production has no AWS Textract credentials, so the Textract path in
// ocr-service.ts is dead there — every photo or PDF silently failed. This module
// gives us a working default:
//
//   PDF   -> embedded text layer via pdfjs. Works with no credentials, and
//            covers the common case of a school booklist or supplier quote that
//            was exported from Word or Excel.
//   XLSX  -> sheet text via xlsx (already a dependency).
//   CSV   -> read directly.
//   Image -> Textract when configured. Without it we say so plainly instead of
//            pretending the file was read.
//
// Scanned PDFs with no text layer are detected and reported as SCANNED_PDF so
// the UI can ask for a typed list rather than quietly producing an empty quote.

import * as XLSX from 'xlsx'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

export type LocalExtractionResult =
  | { ok: true; text: string; source: 'pdf-text' | 'spreadsheet' | 'csv' }
  | { ok: false; code: 'SCANNED_PDF' | 'UNSUPPORTED_TYPE' | 'EMPTY' | 'FAILED'; message: string }

function excelText(buffer: Buffer): string {
  const workbook = XLSX.read(buffer, { type: 'buffer', raw: false, cellDates: false })
  return workbook.SheetNames.map((sheetName) => {
    const sheet = workbook.Sheets[sheetName]
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, blankrows: false })
    return [
      `Sheet: ${sheetName}`,
      ...rows
        .map((row) => row.map((cell) => String(cell ?? '').trim()).filter(Boolean).join(' | '))
        .filter(Boolean),
    ].join('\n')
  }).join('\n\n')
}

/** Counts words the way a human would: runs of letters/digits. */
export function countWords(text: string): number {
  return text.match(/[\p{L}\p{N}][\p{L}\p{N}'/-]*/gu)?.length ?? 0
}

/**
 * Pull the text layer out of a PDF. pdfjs is imported lazily so the cost is
 * only paid when a PDF actually arrives.
 */
export async function extractPdfTextLayer(buffer: Buffer): Promise<LocalExtractionResult> {
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as {
      getDocument: (options: Record<string, unknown>) => { promise: Promise<PdfDocument> }
      GlobalWorkerOptions?: { workerSrc?: string }
    }
    // pdfjs needs a resolvable worker URL even for the in-process fake worker.
    // Resolve it from this module so it works the same in dev and in the
    // container, where the working directory differs from the build output.
    if (pdfjs.GlobalWorkerOptions && !pdfjs.GlobalWorkerOptions.workerSrc) {
      const require = createRequire(import.meta.url)
      const workerPath = require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')
      pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href
    }

    const document = await pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      // Suppress the "no standard font data" warnings pdfjs emits for scans.
      disableFontFace: true,
      isEvalSupported: false,
      verbosity: 0,
    }).promise

    const pages: string[] = []
    const maxPages = Math.min(document.numPages, 30)
    for (let pageNumber = 1; pageNumber <= maxPages; pageNumber++) {
      const page = await document.getPage(pageNumber)
      const content = await page.getTextContent()
      const items = content.items as Array<{ str?: string; hasEOL?: boolean }>
      // Rebuild lines: pdfjs emits fragments, and hasEOL marks the break.
      let line = ''
      const lines: string[] = []
      for (const item of items) {
        if (typeof item.str !== 'string') continue
        line += item.str
        if (item.hasEOL) {
          if (line.trim()) lines.push(line.trim())
          line = ''
        }
      }
      if (line.trim()) lines.push(line.trim())
      pages.push(lines.join('\n'))
    }
    await document.destroy()

    const text = pages.join('\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
    if (countWords(text) < 3) {
      return {
        ok: false,
        code: 'SCANNED_PDF',
        message: 'This PDF looks like a scan, so there is no text to read. Type or paste the list, or send a photo.',
      }
    }
    return { ok: true, text, source: 'pdf-text' }
  } catch {
    return { ok: false, code: 'FAILED', message: 'This PDF could not be opened. Try exporting it again, or type the list.' }
  }
}

type PdfDocument = {
  numPages: number
  getPage: (pageNumber: number) => Promise<{
    getTextContent: () => Promise<{ items: unknown[] }>
  }>
  destroy: () => Promise<void>
}

/**
 * Extract text from a document with no cloud credentials. Returns a typed
 * result so the caller can decide whether to fall back to Textract.
 */
export async function extractTextLocally(
  buffer: Buffer,
  mimeType: string,
  originalName: string,
): Promise<LocalExtractionResult> {
  const extension = originalName.toLowerCase().match(/\.[^.]+$/)?.[0] ?? ''

  if (mimeType === 'application/pdf' || extension === '.pdf') {
    return extractPdfTextLayer(buffer)
  }
  if (['.xlsx', '.xls', '.xlsm'].includes(extension) || mimeType.includes('spreadsheet')) {
    try {
      const text = excelText(buffer)
      if (countWords(text) < 1) return { ok: false, code: 'EMPTY', message: 'This spreadsheet has no readable rows.' }
      return { ok: true, text, source: 'spreadsheet' }
    } catch {
      return { ok: false, code: 'FAILED', message: 'This spreadsheet could not be read.' }
    }
  }
  if (extension === '.csv' || ['text/csv', 'application/csv'].includes(mimeType)) {
    const text = buffer.toString('utf8').replace(/^\uFEFF/, '').trim()
    if (!text) return { ok: false, code: 'EMPTY', message: 'This file is empty.' }
    return { ok: true, text, source: 'csv' }
  }
  if (mimeType.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.webp'].includes(extension)) {
    return {
      ok: false,
      code: 'UNSUPPORTED_TYPE',
      message: 'Reading text from a photo needs the document-reading service, which is not configured. Type or paste the list instead.',
    }
  }
  return { ok: false, code: 'UNSUPPORTED_TYPE', message: 'This file type is not supported.' }
}
