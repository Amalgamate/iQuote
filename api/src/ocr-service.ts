import { randomUUID } from 'node:crypto'
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import {
  DetectDocumentTextCommand,
  GetDocumentTextDetectionCommand,
  StartDocumentTextDetectionCommand,
  TextractClient,
  type Block,
} from '@aws-sdk/client-textract'

export class OcrServiceError extends Error {
  constructor(message: string, readonly code: 'NOT_CONFIGURED' | 'FAILED' | 'TIMEOUT') {
    super(message)
    this.name = 'OcrServiceError'
  }
}

function assertAwsConfigured(requireBucket: boolean) {
  if (!process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY || !process.env.AWS_REGION || (requireBucket && !process.env.AWS_TEXTRACT_BUCKET)) {
    throw new OcrServiceError('Document text extraction is not configured yet. Contact your administrator.', 'NOT_CONFIGURED')
  }
}

function clients() {
  const region = process.env.AWS_REGION || 'ap-south-1'
  return {
    textract: new TextractClient({ region }),
    s3: new S3Client({ region }),
  }
}

/** Report only non-secret environment state for the super-admin operations screen. */
export function ocrEnvironmentStatus() {
  const credentialsConfigured = Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY && process.env.AWS_REGION)
  return {
    configured: credentialsConfigured,
    photoConfigured: credentialsConfigured,
    scannedPdfConfigured: credentialsConfigured && Boolean(process.env.AWS_TEXTRACT_BUCKET),
    region: process.env.AWS_REGION || null,
    accessKeyConfigured: Boolean(process.env.AWS_ACCESS_KEY_ID),
    secretKeyConfigured: Boolean(process.env.AWS_SECRET_ACCESS_KEY),
    bucketConfigured: Boolean(process.env.AWS_TEXTRACT_BUCKET),
  }
}

function textFromBlocks(blocks: Block[]) {
  return blocks.filter((block) => block.BlockType === 'LINE' && block.Text).map((block) => block.Text as string).join('\n')
}

async function extractPdfText(buffer: Buffer) {
  assertAwsConfigured(true)
  const bucket = process.env.AWS_TEXTRACT_BUCKET as string
  const key = `iquote-document-intake/${randomUUID()}.pdf`
  const { textract, s3 } = clients()
  let uploaded = false
  try {
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: buffer, ContentType: 'application/pdf', ServerSideEncryption: 'AES256' }))
    uploaded = true
    const started = await textract.send(new StartDocumentTextDetectionCommand({ DocumentLocation: { S3Object: { Bucket: bucket, Name: key } } }))
    if (!started.JobId) throw new OcrServiceError('Textract did not start the document scan.', 'FAILED')

    const deadline = Date.now() + 120_000
    let firstPage
    while (Date.now() < deadline) {
      firstPage = await textract.send(new GetDocumentTextDetectionCommand({ JobId: started.JobId }))
      if (firstPage.JobStatus === 'SUCCEEDED' || firstPage.JobStatus === 'PARTIAL_SUCCESS') break
      if (firstPage.JobStatus === 'FAILED') throw new OcrServiceError('Textract could not read this PDF.', 'FAILED')
      await new Promise((resolve) => setTimeout(resolve, 1_500))
    }
    if (!firstPage || (firstPage.JobStatus !== 'SUCCEEDED' && firstPage.JobStatus !== 'PARTIAL_SUCCESS')) {
      throw new OcrServiceError('The PDF scan took too long. Try a smaller document.', 'TIMEOUT')
    }

    const blocks = [...(firstPage.Blocks ?? [])]
    let nextToken = firstPage.NextToken
    while (nextToken) {
      const page = await textract.send(new GetDocumentTextDetectionCommand({ JobId: started.JobId, NextToken: nextToken }))
      blocks.push(...(page.Blocks ?? []))
      nextToken = page.NextToken
    }
    return textFromBlocks(blocks)
  } catch (error) {
    if (error instanceof OcrServiceError) throw error
    throw new OcrServiceError('Textract could not read this document. Please try again.', 'FAILED')
  } finally {
    if (uploaded) await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })).catch(() => undefined)
    textract.destroy()
    s3.destroy()
  }
}

/** Extracts text from JPEG/PNG images or a PDF via AWS Textract. WebP is converted by document-intake. */
export async function extractTextFromBuffer(buffer: Buffer, mimeType: string): Promise<string> {
  if (mimeType === 'application/pdf') return extractPdfText(buffer)
  if (!['image/jpeg', 'image/png'].includes(mimeType)) {
    throw new OcrServiceError('Textract supports JPEG and PNG images. Convert this image and try again.', 'FAILED')
  }
  assertAwsConfigured(false)
  const { textract, s3 } = clients()
  try {
    const response = await textract.send(new DetectDocumentTextCommand({ Document: { Bytes: buffer } }))
    return textFromBlocks(response.Blocks ?? [])
  } catch {
    throw new OcrServiceError('Textract could not read this image. Please try a clearer image.', 'FAILED')
  } finally {
    textract.destroy()
    s3.destroy()
  }
}
