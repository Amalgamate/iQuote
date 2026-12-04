import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { countWords, extractPdfTextLayer, extractTextLocally } from '../src/local-extract.js'

/**
 * These tests exist because the production box has no AWS credentials. The
 * extractor must therefore either read a file locally or say clearly that it
 * could not — never return empty text as if it had succeeded.
 */

describe('countWords', () => {
  it('counts words the way a human would', () => {
    expect(countWords('Oxford Primary Maths 4')).toBe(4)
    expect(countWords('   ')).toBe(0)
    expect(countWords('')).toBe(0)
  })
})

describe('extractTextLocally - CSV', () => {
  it('reads a CSV booklist and strips a BOM', () => {
    const csv = '\uFEFFTitle,Quantity\nOxford Primary Maths 4,2\n'
    const result = extractTextLocally(Buffer.from(csv, 'utf8'), 'text/csv', 'list.csv')
    return result.then((value) => {
      expect(value.ok).toBe(true)
      if (!value.ok) return
      expect(value.source).toBe('csv')
      expect(value.text).toContain('Oxford Primary Maths 4')
      expect(value.text.startsWith('\uFEFF')).toBe(false)
    })
  })

  it('rejects an empty CSV rather than returning blank text', async () => {
    const result = await extractTextLocally(Buffer.from('   ', 'utf8'), 'text/csv', 'list.csv')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.code).toBe('EMPTY')
  })
})

describe('extractTextLocally - spreadsheet', () => {
  it('reads sheet rows as pipe-separated text', async () => {
    const workbook = XLSX.utils.book_new()
    const sheet = XLSX.utils.aoa_to_sheet([['Title', 'Qty'], ['Oxford Primary Maths 4', 2]])
    XLSX.utils.book_append_sheet(workbook, sheet, 'Booklist')
    const buffer = Buffer.from(XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }))

    const result = await extractTextLocally(
      buffer,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'booklist.xlsx',
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.source).toBe('spreadsheet')
    expect(result.text).toContain('Sheet: Booklist')
    expect(result.text).toContain('Oxford Primary Maths 4 | 2')
  })

  it('never throws on a blob that is not really a spreadsheet', async () => {
    // xlsx tolerates garbage and reads it as a single text cell, which is fine:
    // the guarantee we care about is that the caller gets a typed result and no
    // exception, so a bad upload cannot take the request down.
    const result = await extractTextLocally(Buffer.from('not a spreadsheet'), 'application/vnd.ms-excel', 'broken.xls')
    expect(typeof result.ok).toBe('boolean')
    if (!result.ok) expect(result.code).toBeTruthy()
  })
})

describe('extractTextLocally - images', () => {
  it('says plainly that a photo cannot be read without the OCR service', async () => {
    const result = await extractTextLocally(Buffer.from('fake-image'), 'image/jpeg', 'list.jpg')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.code).toBe('UNSUPPORTED_TYPE')
    // The message must be actionable, not a silent failure.
    expect(result.message).toMatch(/type|paste|photo/i)
  })
})

describe('extractTextLocally - unknown types', () => {
  it('rejects a type it cannot handle', async () => {
    const result = await extractTextLocally(Buffer.from('x'), 'application/zip', 'archive.zip')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.code).toBe('UNSUPPORTED_TYPE')
  })
})

describe('extractPdfTextLayer', () => {
  it('reports a PDF it cannot open rather than pretending it was empty', async () => {
    const result = await extractPdfTextLayer(Buffer.from('%PDF-1.4 not really a pdf'))
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(['FAILED', 'SCANNED_PDF']).toContain(result.code)
    expect(result.message.length).toBeGreaterThan(10)
  })
})
