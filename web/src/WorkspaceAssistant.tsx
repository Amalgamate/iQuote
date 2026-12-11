import { useRef, useState, type FormEvent } from 'react'
import { apiRequest } from './api'
import './WorkspaceAssistant.css'

export type DraftProposal = {
  ok: true
  customerName: string | null
  lines: Array<{ description: string; quantity: number; unit: string; unitPrice: number; taxRate: number | null; needsPrice: boolean }>
  notes: string | null
  validDays: number | null
  assumptions: string[]
  questions: string[]
  warnings: string[]
}
type ChatReply = { ok: true; reply: string; proposal: DraftProposal | null }
type ChatMessage = { role: 'user' | 'assistant'; content: string; proposal?: DraftProposal | null }

export default function WorkspaceAssistant({ onUseDraft, open: openProp, onOpenChange }: { onUseDraft: (proposal: DraftProposal) => void; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  const [openState, setOpenState] = useState(false)
  /*
   * Controlled when the parent passes `open` (the mobile More sheet opens the
   * assistant by setting it), uncontrolled otherwise. The launcher is hidden on a
   * phone, so the sheet is the only way in there — it has to be able to drive it.
   */
  const open = openProp ?? openState
  const setOpen = (next: boolean | ((current: boolean) => boolean)) => {
    const value = typeof next === 'function' ? next(open) : next
    if (openProp === undefined) setOpenState(value)
    onOpenChange?.(value)
  }
  const [messages, setMessages] = useState<ChatMessage[]>([{ role: 'assistant', content: 'Hi! I can answer questions about this workspace, read a customer file, or prepare a quote draft from your catalogue. I’ll leave every quote for you to review before sending.' }])
  const [input, setInput] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [attachmentText, setAttachmentText] = useState('')
  const [readingFile, setReadingFile] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  const chooseFile = async (selected: File | undefined) => {
    if (!selected) return
    setError('')
    setFile(selected)
    setAttachmentText('')
    setReadingFile(true)
    try {
      const form = new FormData()
      form.append('document', selected)
      const extracted = await apiRequest<{ extractedText: string }>('/api/quotes/document-draft', { method: 'POST', body: form })
      setAttachmentText(extracted.extractedText)
    } catch (requestError) {
      setFile(null)
      setError(requestError instanceof Error ? requestError.message : 'Could not read this file.')
    } finally {
      setReadingFile(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  const send = async (event: FormEvent) => {
    event.preventDefault()
    const text = input.trim() || (attachmentText ? 'Read this customer file and help me prepare a quote. List any questions or missing details.' : '')
    if (!text || sending || readingFile) return
    const userMessage: ChatMessage = { role: 'user', content: text + (file ? `\n[Attached: ${file.name}]` : '') }
    const nextMessages = [...messages, userMessage]
    setMessages(nextMessages)
    setInput('')
    setError('')
    setSending(true)
    try {
      const response = await apiRequest<ChatReply>('/api/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({
          text,
          attachmentText,
          conversation: messages.slice(-8).map(({ role, content }) => ({ role, content })),
        }),
      })
      setMessages((current) => [...current, { role: 'assistant', content: response.reply, proposal: response.proposal }])
      setFile(null)
      setAttachmentText('')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'The assistant could not answer. Please try again.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="workspace-assistant-root">
      {open && <section className="workspace-assistant-panel" aria-label="Workspace AI assistant">
        <header className="workspace-assistant-header"><div><span className="workspace-assistant-mark">✦</span><div><strong>iQuote Assistant</strong><small>Workspace-aware · quote drafts need your review</small></div></div><button type="button" aria-label="Close assistant" onClick={() => setOpen(false)}>×</button></header>
        <div className="workspace-assistant-messages" aria-live="polite">
          {messages.map((message, index) => <div className={`workspace-assistant-message ${message.role}`} key={`${index}-${message.role}`}><p>{message.content}</p>{message.proposal && <button className="button button-primary" type="button" onClick={() => { onUseDraft(message.proposal!); setOpen(false) }}>Open this quote draft</button>}</div>)}
          {sending && <div className="workspace-assistant-message assistant"><p>Thinking…</p></div>}
        </div>
        {error && <p className="workspace-assistant-error" role="alert">{error}</p>}
        {file && <div className="workspace-assistant-file"><span>{readingFile ? 'Reading' : 'Ready'}: {file.name}</span><button type="button" onClick={() => { setFile(null); setAttachmentText('') }} aria-label="Remove attachment">×</button></div>}
        <form className="workspace-assistant-compose" onSubmit={(event) => void send(event)}>
          <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp,.pdf,.xlsx,.xls,.csv" hidden onChange={(event) => void chooseFile(event.target.files?.[0])} />
          <button type="button" className="workspace-assistant-attach" onClick={() => fileInput.current?.click()} disabled={sending || readingFile} aria-label="Attach a file">＋</button>
          <textarea value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask about your workspace or request a quote draft…" rows={2} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(event as unknown as FormEvent) } }} />
          <button type="submit" disabled={sending || readingFile || (!input.trim() && !attachmentText)} aria-label="Send message">↑</button>
        </form>
        <small className="workspace-assistant-footnote">Files: PDF, photo, spreadsheet, or CSV. Prices come from your catalogue or explicit instructions.</small>
      </section>}
      <button type="button" className="workspace-assistant-launcher" onClick={() => setOpen((current) => !current)} aria-label={open ? 'Close iQuote Assistant' : 'Open iQuote Assistant'}>{open ? '×' : '✦'}<span>{open ? 'Close' : 'Ask iQuote AI'}</span></button>
    </div>
  )
}
