import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import QuoteChatter from './QuoteChatter'
import './index.css'
import './ui-fixes.css'
import './Workspace.css'

// Mock the chatter API so the panel renders with realistic data, including
// attachments, without a backend.
const now = new Date()
const iso = (offsetHours: number) => new Date(now.getTime() - offsetHours * 3600_000).toISOString()

const pngPixel = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFElEQVR4nGNgGAWjYBSMglEwCkYBAAV4AAF8GqEaAAAAAElFTkSuQmCC'

function pngBytes() {
  const binary = atob(pngPixel)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input)
  if (String(url).includes('/attachments/')) {
    return new Response(pngBytes(), { status: 200, headers: { 'Content-Type': 'image/png' } })
  }
  if (url.includes('/messages') && (!init || init.method !== 'POST')) {
    return new Response(JSON.stringify({
      messages: [
        { id: 'm1', authorType: 'CUSTOMER', authorName: 'Hussein', content: 'hi', createdAt: iso(3) },
        { id: 'm2', authorType: 'BUSINESS', authorName: 'mella gitonga', content: 'did you get the quote?', createdAt: iso(2) },
        { id: 'm3', authorType: 'BUSINESS', authorName: 'mella gitonga', content: 'Njaje we can converse here', createdAt: iso(2) },
        { id: 'm4', authorType: 'CUSTOMER', authorName: 'Hussein', content: 'Proceed please.', createdAt: iso(1) },
        { id: 'm5', authorType: 'BUSINESS', authorName: 'mella gitonga', content: 'Already on it', createdAt: iso(1), attachments: [
          { id: 'a1', originalFilename: 'quotation-preview.png', mimeType: 'image/png', sizeBytes: 248_113, uploaderName: 'mella gitonga', createdAt: iso(1) },
          { id: 'a2', originalFilename: 'price-list-2026.pdf', mimeType: 'application/pdf', sizeBytes: 1_204_880, uploaderName: 'mella gitonga', createdAt: iso(1) },
        ] },
      ],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  return new Response(JSON.stringify({ message: { id: 'new' } }), { status: 201, headers: { 'Content-Type': 'application/json' } })
}) as typeof fetch

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <div style={{ padding: 24, background: '#f6f8f6', minHeight: '100vh' }}>
      <QuoteChatter quoteId="demo" mode="business" />
    </div>
  </StrictMode>,
)
