import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { DocumentIntakeError, documentWordCount, extractTextFromDocument } from '../src/document-intake.js'

const detailedRows = [
  ['Description', 'Quantity', 'Unit price', 'Notes'],
  ['Prepare twenty chairs and tables for a full day customer conference at the main venue', '20', '4500', 'Include delivery and setup before eight in the morning'],
  ['Print and bind the agenda, speaker profiles, venue map, and participant information sheets', '40', '250', 'Use full colour on both sides'],
]

describe('extractTextFromDocument', () => {
  it('reads CSV rows as editable text', async () => {
    const csv = Buffer.from(detailedRows.map((row) => row.join(',')).join('\n'))
    const result = await extractTextFromDocument(csv, 'text/csv', 'request.csv')
    expect(result).toContain('full day customer conference')
    expect(documentWordCount(result)).toBeGreaterThanOrEqual(20)
  })

  it('reads all populated spreadsheet rows as text', async () => {
    const book = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(detailedRows), 'Client request')
    const xlsx = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer
    const result = await extractTextFromDocument(xlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'request.xlsx')
    expect(result).toContain('Sheet: Client request')
    expect(result).toContain('Print and bind the agenda')
  })

  it('rejects documents with fewer than twenty words', async () => {
    await expect(extractTextFromDocument(Buffer.from('one two three four five'), 'text/csv', 'short.csv'))
      .rejects.toMatchObject<DocumentIntakeError>({ code: 'NOT_ENOUGH_TEXT', message: 'Could not extract enough text from document' })
  })

  it('rejects unsupported file types', async () => {
    await expect(extractTextFromDocument(Buffer.from('x'), 'text/plain', 'request.txt'))
      .rejects.toMatchObject<DocumentIntakeError>({ code: 'UNSUPPORTED_TYPE' })
  })
})
