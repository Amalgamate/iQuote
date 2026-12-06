// Self-hosted OCR.
//
// Reads text from photos and scanned PDFs using Tesseract, running inside the
// API container. No cloud account, no per-page billing, no network egress.
//
// Why not AWS Textract: it is a paid service and the production AWS account is
// on the free tier, so every call failed with SubscriptionRequiredException.
// The previous implementation is gone rather than kept behind a flag — a second
// code path that can never run in production is just something to misread later.
//
// Pipeline:
//   image       -> Tesseract directly (sharp normalises size/format first)
//   scanned PDF -> pdftoppm renders each page to PNG, then Tesseract per page
//
// Digital PDFs never reach here: document-intake extracts their text layer
// locally and only calls in when that comes back empty.

import { execFile } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import sharp from 'sharp'

const run = promisify(execFile)

export class OcrServiceError extends Error {
  constructor(message: string, readonly code: 'NOT_CONFIGURED' | 'FAILED' | 'TIMEOUT') {
    super(message)
    this.name = 'OcrServiceError'
  }
}

/** Bumped when the engine or its language data changes, surfaced to admins. */
const OCR_ENGINE = 'tesseract'

/** Pages beyond this are skipped — a 200-page scan is a different product problem. */
const MAX_PDF_PAGES = 30

/** Rendering above this DPI costs time without improving Tesseract's accuracy. */
const PDF_RENDER_DPI = 200

/**
 * Cached probe result. `tesseract --version` costs ~50ms; the superadmin panel
 * polls operations, so we do not want that on every request.
 */
let availability: { at: number; ready: boolean; version: string | null } | null = null
const AVAILABILITY_TTL_MS = 60_000

async function tesseractVersion(): Promise<string | null> {
  try {
    const { stdout } = await run('tesseract', ['--version'], { timeout: 5_000 })
    // First line looks like: tesseract 5.3.4
    const match = stdout.match(/tesseract\s+v?([\w.]+)/i)
    return match ? match[1] : stdout.split('\n')[0]?.trim() || null
  } catch {
    return null
  }
}

async function detectAvailability() {
  if (availability && Date.now() - availability.at < AVAILABILITY_TTL_MS) return availability
  const version = await tesseractVersion()
  availability = { at: Date.now(), ready: version !== null, version }
  return availability
}

/**
 * Report only non-secret engine state for the super-admin operations screen.
 *
 * Unlike the old implementation this reflects whether the engine can actually
 * run, not whether some env vars are set — the previous version reported
 * "configured" for credentials that failed every call.
 */
export async function ocrEnvironmentStatus() {
  const engine = await detectAvailability()
  const pdf = await hasPdfRenderer()
  return {
    configured: engine.ready,
    photoConfigured: engine.ready,
    scannedPdfConfigured: engine.ready && pdf,
    engine: OCR_ENGINE,
    engineVersion: engine.version,
    pdfRendererConfigured: pdf,
    maxPdfPages: MAX_PDF_PAGES,
  }
}

let pdfRenderer: boolean | null = null

/** pdftoppm ships with poppler-utils and is what turns a scanned PDF into images. */
async function hasPdfRenderer(): Promise<boolean> {
  if (pdfRenderer !== null) return pdfRenderer
  try {
    await run('pdftoppm', ['-v'], { timeout: 5_000 })
    pdfRenderer = true
  } catch {
    pdfRenderer = false
  }
  return pdfRenderer
}

async function assertReady(requirePdfRenderer: boolean) {
  const engine = await detectAvailability()
  if (!engine.ready) {
    throw new OcrServiceError('The document reader is not available on this server. Contact your administrator.', 'NOT_CONFIGURED')
  }
  if (requirePdfRenderer && !(await hasPdfRenderer())) {
    throw new OcrServiceError('This server cannot read scanned PDFs yet. Send a photo, or type the list.', 'NOT_CONFIGURED')
  }
}

/**
 * Runs Tesseract over an image file and returns its text.
 *
 * `--psm 6` ("assume a single uniform block of text") suits the real inputs
 * here — booklists, supplier quotes, photographed price sheets — far better
 * than the default page-segmentation mode, which expects a full page layout
 * and tends to split a column list into fragments.
 */
async function tesseractOnFile(imagePath: string): Promise<string> {
  try {
    const { stdout } = await run(
      'tesseract',
      [imagePath, 'stdout', '--psm', '6', '-l', 'eng'],
      { timeout: 60_000, maxBuffer: 16 * 1024 * 1024 },
    )
    return stdout
  } catch (error) {
    const timedOut = (error as { killed?: boolean }).killed === true
    throw new OcrServiceError(
      timedOut ? 'Reading this document took too long. Try a smaller file.' : 'This document could not be read. Try a clearer image.',
      timedOut ? 'TIMEOUT' : 'FAILED',
    )
  }
}

/**
 * Normalises an image before OCR: rotates by EXIF orientation (phone photos are
 * routinely sideways), greyscales, and caps the long edge. Upscaling a small
 * photo genuinely helps Tesseract; 2400px is where returns flatten out.
 */
async function prepareImage(buffer: Buffer): Promise<Buffer> {
  try {
    return await sharp(buffer)
      .rotate()
      .grayscale()
      .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: false })
      .png()
      .toBuffer()
  } catch {
    throw new OcrServiceError('This image could not be opened. Try a JPEG or PNG.', 'FAILED')
  }
}

async function extractImageText(buffer: Buffer): Promise<string> {
  await assertReady(false)
  const prepared = await prepareImage(buffer)
  const dir = await mkdtemp(join(tmpdir(), 'iquote-ocr-'))
  try {
    const imagePath = join(dir, 'page.png')
    await writeFile(imagePath, prepared)
    return await tesseractOnFile(imagePath)
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
}

async function extractPdfText(buffer: Buffer): Promise<string> {
  await assertReady(true)
  const dir = await mkdtemp(join(tmpdir(), 'iquote-ocr-'))
  try {
    const pdfPath = join(dir, 'document.pdf')
    await writeFile(pdfPath, buffer)

    // Render pages to PNG. -r sets DPI; -png keeps output lossless for OCR.
    try {
      await run(
        'pdftoppm',
        ['-png', '-r', String(PDF_RENDER_DPI), '-f', '1', '-l', String(MAX_PDF_PAGES), pdfPath, join(dir, 'page')],
        { timeout: 120_000, maxBuffer: 16 * 1024 * 1024 },
      )
    } catch (error) {
      const timedOut = (error as { killed?: boolean }).killed === true
      throw new OcrServiceError(
        timedOut ? 'This PDF took too long to open. Try a smaller document.' : 'This PDF could not be opened. Try exporting it again, or send photos of the pages.',
        timedOut ? 'TIMEOUT' : 'FAILED',
      )
    }

    // pdftoppm names pages page-1.png, page-2.png … but zero-pads once there
    // are 10+ pages. Sort numerically rather than lexically so page 10 does not
    // land between 1 and 2.
    const pages = (await readdir(dir))
      .filter((name) => name.startsWith('page') && name.endsWith('.png'))
      .sort((a, b) => {
        const num = (value: string) => Number(value.match(/(\d+)/)?.[1] ?? 0)
        return num(a) - num(b)
      })
    if (pages.length === 0) {
      throw new OcrServiceError('This PDF has no pages to read.', 'FAILED')
    }

    const texts: string[] = []
    for (const page of pages) {
      const text = await tesseractOnFile(join(dir, page))
      if (text.trim()) texts.push(text.trim())
    }
    return texts.join('\n\n')
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
}

/** Extracts text from a JPEG/PNG image or a scanned PDF using local Tesseract. */
export async function extractTextFromBuffer(buffer: Buffer, mimeType: string): Promise<string> {
  if (mimeType === 'application/pdf') return extractPdfText(buffer)
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
    throw new OcrServiceError('Send a JPEG, PNG or WebP image, or a PDF.', 'FAILED')
  }
  return extractImageText(buffer)
}

/** Reads a file back as text — used by tests and the intake path for sanity checks. */
export async function readTextFile(path: string): Promise<string> {
  return readFile(path, 'utf8')
}
