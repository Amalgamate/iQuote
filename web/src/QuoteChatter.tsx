import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from 'react'
import { apiRequest, publicApiUrl } from './api'

type Attachment = {
  id: string
  originalFilename: string
  mimeType: string
  sizeBytes: number
  uploaderName: string
  createdAt: string
}

type Message = {
  id: string
  authorType: string
  authorName: string
  content: string
  createdAt: string
  attachments?: Attachment[]
}

/** A file the user has picked but not yet sent. */
type PendingAttachment = {
  key: string
  file: File
  previewUrl: string
}

const MAX_ATTACHMENT_BYTES = 6 * 1024 * 1024
const ACCEPTED_ATTACHMENT_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'text/plain',
  'text/csv',
]

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function isImage(mimeType: string) {
  return mimeType.startsWith('image/')
}

export default function QuoteChatter({ quoteId, token, jobToken, mode, readOnly = false }: { quoteId?: string; token?: string; jobToken?: string; mode: 'business' | 'customer'; readOnly?: boolean }) {
  const [messages, setMessages] = useState<Message[]>([])
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState<PendingAttachment[]>([])
  const [dragging, setDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const messagesRef = useRef<HTMLDivElement | null>(null)
  const base = mode === 'customer' ? jobToken ? `/api/public/jobs/${encodeURIComponent(jobToken)}` : `/api/public/quotes/${encodeURIComponent(token ?? '')}` : `/api/quotes/${encodeURIComponent(quoteId ?? '')}`

  const refresh = useCallback(async () => {
    try {
      const result = await apiRequest<{ messages: Message[] }>(`${base}/messages`)
      setMessages(result.messages)
      setError('')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load this conversation.')
    } finally { setLoading(false) }
  }, [base])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh() }, mode === 'customer' ? 30000 : 15000)
    return () => window.clearInterval(timer)
  }, [refresh])

  // Keep the newest message in view as the thread grows.
  useEffect(() => {
    const node = messagesRef.current
    if (!node) return
    node.scrollTop = node.scrollHeight
  }, [messages.length])

  // Object URLs are minted for local previews; release them when they go away
  // so a long session does not leak blobs.
  useEffect(() => () => {
    setPending((current) => {
      for (const item of current) URL.revokeObjectURL(item.previewUrl)
      return []
    })
  }, [])

  const addFiles = useCallback((files: FileList | File[]) => {
    const incoming = Array.from(files)
    if (!incoming.length) return
    const accepted: PendingAttachment[] = []
    let rejected = ''
    for (const file of incoming) {
      if (!ACCEPTED_ATTACHMENT_TYPES.includes(file.type)) { rejected = 'Only PDF, image, TXT, or CSV files can be shared.'; continue }
      if (file.size > MAX_ATTACHMENT_BYTES) { rejected = 'Attachments must be 6 MB or smaller.'; continue }
      accepted.push({ key: `${file.name}-${file.size}-${file.lastModified}`, file, previewUrl: isImage(file.type) ? URL.createObjectURL(file) : '' })
    }
    if (rejected) setError(rejected)
    if (accepted.length) {
      setPending((current) => {
        const seen = new Set(current.map((item) => item.key))
        return [...current, ...accepted.filter((item) => !seen.has(item.key))]
      })
    }
  }, [])

  const removePending = (key: string) => {
    setPending((current) => {
      const target = current.find((item) => item.key === key)
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl)
      return current.filter((item) => item.key !== key)
    })
  }

  const readAsBase64 = (file: File) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('That file could not be read.'))
    reader.onload = () => {
      const result = String(reader.result ?? '')
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.readAsDataURL(file)
  })

  const send = async (event: FormEvent) => {
    event.preventDefault()
    const value = content.trim()
    const files = pending.map((item) => item.file)
    if ((!value && !files.length) || sending) return
    setSending(true)
    setError('')
    try {
      if (files.length) {
        // One file per request keeps the payload small; the API writes the
        // message and its attachment together, so a partial send is still a
        // valid thread entry.
        for (const file of files) {
          const contentBase64 = await readAsBase64(file)
          await apiRequest(`${base}/messages/attachments`, {
            method: 'POST',
            body: JSON.stringify({ content: value || `Shared ${file.name}`, filename: file.name, mimeType: file.type, contentBase64 }),
          })
        }
        setContent('')
        for (const item of pending) if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
        setPending([])
      } else {
        await apiRequest(`${base}/messages`, { method: 'POST', body: JSON.stringify({ content: value }) })
        setContent('')
      }
      await refresh()
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Unable to send your message.') }
    finally { setSending(false) }
  }

  // Pasting a screenshot straight into the box is the fastest way to share
  // what you are looking at.
  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(event.clipboardData?.files ?? [])
    if (!files.length) return
    event.preventDefault()
    addFiles(files)
  }

  const onDrop = (event: React.DragEvent<HTMLFormElement>) => {
    const files = Array.from(event.dataTransfer?.files ?? [])
    if (!files.length) return
    event.preventDefault()
    setDragging(false)
    addFiles(files)
  }

  const attachmentUrl = (attachmentId: string) => mode === 'customer'
    ? `${base}/attachments/${encodeURIComponent(attachmentId)}`
    : `/api/quotes/${encodeURIComponent(quoteId ?? '')}/messages/attachments/${encodeURIComponent(attachmentId)}`

  // Image previews are fetched as authenticated blobs rather than pointed at
  // directly, so a private file never 403s into a broken-image glyph.
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({})

  useEffect(() => {
    const imageAttachments = messages.flatMap((message) => message.attachments ?? [])
      .filter((attachment) => isImage(attachment.mimeType))
    if (!imageAttachments.length) return
    let cancelled = false
    const urls: Record<string, string> = {}
    const controller = new AbortController()
    void Promise.all(imageAttachments.map(async (attachment) => {
      try {
        const response = await fetch(attachmentUrl(attachment.id), {
          credentials: mode === 'business' ? 'include' : 'same-origin',
          signal: controller.signal,
        })
        if (!response.ok) return
        const blob = await response.blob()
        const objectUrl = URL.createObjectURL(blob)
        urls[attachment.id] = objectUrl
      } catch {
        // Preview is best effort; the card still opens the file on click.
      }
    })).then(() => {
      if (cancelled) {
        Object.values(urls).forEach((url) => URL.revokeObjectURL(url))
        return
      }
      setPreviewUrls((current) => ({ ...current, ...urls }))
    })
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [messages, mode, quoteId, token, jobToken])

  useEffect(() => () => {
    Object.values(previewUrls).forEach((url) => URL.revokeObjectURL(url))
  }, [previewUrls])

  const openAttachment = async (attachment: Attachment) => {
    const url = attachmentUrl(attachment.id)
    try {
      const response = await fetch(url, { credentials: mode === 'business' ? 'include' : 'same-origin' })
      if (!response.ok) throw new Error('That file could not be opened.')
      const blob = await response.blob()
      const objectUrl = URL.createObjectURL(blob)
      window.open(objectUrl, '_blank', 'noopener')
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000)
    } catch {
      // A popup blocker can refuse the new tab; fall back to a direct link.
      window.open(mode === 'customer' ? publicApiUrl(url) : url, '_blank', 'noopener')
    }
  }

  return <section className={`quote-chatter ${mode === 'customer' ? 'quote-chatter-customer' : ''}`} aria-label={jobToken ? 'Project conversation' : 'Quote conversation'}>
    <div className="chatter-heading"><div><h2>Conversation</h2><p>{jobToken ? 'Keep project questions and updates together.' : 'Keep quote questions and answers together.'}</p></div><span className="chatter-live"><i /> Shared thread</span></div>
    <div className="chatter-messages" aria-live="polite" ref={messagesRef}>
      {loading && <p className="chatter-empty">Loading conversation…</p>}
      {!loading && messages.length === 0 && <p className="chatter-empty">No messages yet. Start the conversation about this {jobToken ? 'project' : 'quote'}.</p>}
      {messages.map((message) => <article className={`chatter-message ${message.authorType === (mode === 'business' ? 'BUSINESS' : 'CUSTOMER') ? 'own-message' : ''}`} key={message.id}>
        <div className="chatter-message-meta"><strong>{message.authorName}</strong><time dateTime={message.createdAt}>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(message.createdAt))}</time></div>
        {message.content && <p>{message.content}</p>}
        {message.attachments?.length ? <div className="chatter-attachments">
          {message.attachments.map((attachment) => <button className="chatter-attachment" type="button" key={attachment.id} onClick={() => void openAttachment(attachment)}>
            {isImage(attachment.mimeType) && previewUrls[attachment.id]
              ? <img src={previewUrls[attachment.id]} alt={attachment.originalFilename} loading="lazy" />
              : <span className="chatter-attachment-icon" aria-hidden="true">⎘</span>}
            <span className="chatter-attachment-meta"><strong>{attachment.originalFilename}</strong><small>{formatBytes(attachment.sizeBytes)}</small></span>
          </button>)}
        </div> : null}
      </article>)}
    </div>
    {error && <p className="chatter-error" role="alert">{error}</p>}
    {readOnly ? <p className="chatter-closed" role="status">This quote has expired. The conversation is available to read, but messaging is closed.</p> : <form
      className={`chatter-compose ${dragging ? 'is-dragging' : ''}`}
      onSubmit={(event) => void send(event)}
      onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      {pending.length > 0 && <div className="chatter-pending">
        {pending.map((item) => <span className="chatter-pending-chip" key={item.key}>
          {item.previewUrl ? <img src={item.previewUrl} alt="" /> : <span className="chatter-attachment-icon" aria-hidden="true">⎘</span>}
          <span className="chatter-pending-name">{item.file.name}<small>{formatBytes(item.file.size)}</small></span>
          <button type="button" onClick={() => removePending(item.key)} aria-label={`Remove ${item.file.name}`}>×</button>
        </span>)}
      </div>}
      <label className="sr-only" htmlFor={`chatter-${mode}-${quoteId ?? jobToken ?? token}`}>Write a message</label>
      <textarea id={`chatter-${mode}-${quoteId ?? jobToken ?? token}`} value={content} onChange={(event) => setContent(event.target.value)} onPaste={(event) => onPaste(event)} maxLength={4000} rows={3} placeholder="Write a message, paste a screenshot, or attach a file…" />
      <div className="chatter-compose-bar">
        <div className="chatter-actions">
          <input ref={fileInputRef} type="file" multiple hidden accept={ACCEPTED_ATTACHMENT_TYPES.join(',')} onChange={(event) => { if (event.target.files) addFiles(event.target.files); event.target.value = '' }} />
          <button className="chatter-action" type="button" onClick={() => fileInputRef.current?.click()} title="Attach a file" aria-label="Attach a file">
            <span aria-hidden="true">⎘</span> Attach
          </button>
          <button className="chatter-action" type="button" onClick={() => fileInputRef.current?.click()} title="Upload an image" aria-label="Upload an image">
            <span aria-hidden="true">⇧</span> Upload
          </button>
          <button className="chatter-action" type="button" onClick={() => { void navigator.clipboard?.read?.().then(async (items) => {
            for (const item of items) {
              if (!item.types.includes('image/png')) continue
              // The clipboard hands back a Blob; wrap it so it behaves like a
              // picked file everywhere else in the compose flow.
              const blob = await item.getType('image/png')
              const file = new File([blob], 'pasted-image.png', { type: 'image/png' })
              addFiles([file])
              break
            }
          }).catch(() => setError('Your browser blocked clipboard access. Paste with Ctrl+V instead.')) }} title="Paste from clipboard" aria-label="Paste from clipboard">
            <span aria-hidden="true">⎘</span> Paste
          </button>
        </div>
        <button className="button button-primary chatter-send" type="submit" disabled={(!content.trim() && !pending.length) || sending}>{sending ? 'Sending…' : 'Send message'}</button>
      </div>
      <div className="chatter-compose-foot"><small>{content.length}/4000 · Visible to both sides</small></div>
    </form>}
  </section>
}
