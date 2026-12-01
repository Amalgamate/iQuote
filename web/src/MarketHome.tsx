import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import './MarketHome.css'

/*
 * Public iQuote Market homepage (frontend prototype).
 *
 * Nothing on this page talks to the backend. Uploads, the sourcing request and the
 * "Ask iQuote" assistant are demonstrations: they keep state in the browser only and
 * say so. Supplier cards are labelled sample content. See docs/MARKET_HOME_REDESIGN.md.
 */

type IconName =
  | 'upload' | 'image' | 'clipboard' | 'search' | 'arrow' | 'file' | 'x' | 'menu' | 'pin' | 'check' | 'chat' | 'send'
  | 'book' | 'building' | 'medical' | 'printer' | 'tool' | 'monitor' | 'utensils' | 'car' | 'briefcase' | 'bag'

const ICONS: Record<IconName, ReactNode> = {
  upload: <><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M21 16l-5-5-8 8" /></>,
  clipboard: <><rect x="6" y="4" width="12" height="17" rx="2" /><path d="M9 4h6v3H9zM9 12h6M9 16h4" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  file: <><path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" /><path d="M14 3v5h5" /></>,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  pin: <><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  chat: <path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />,
  send: <path d="M4 12l16-8-6 16-3-7-7-1z" />,
  book: <path d="M4 19.5V5a2 2 0 0 1 2-2h13v14H6a2 2 0 0 0-2 2.5zm0 0A2 2 0 0 0 6 21.5h13V17" />,
  building: <><path d="M4 21V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v17" /><path d="M15 9h4a1 1 0 0 1 1 1v11" /><path d="M2 21h20" /><path d="M8 7h3M8 11h3M8 15h3" /></>,
  medical: <><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M12 8v8M8 12h8" /></>,
  printer: <><path d="M7 9V3h10v6" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M7 14h10v7H7z" /></>,
  tool: <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />,
  monitor: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>,
  utensils: <><path d="M6 3v7a2 2 0 0 0 4 0V3M8 12v9" /><path d="M17 3c-2 1.5-3 4-3 7h3v11" /></>,
  car: <><path d="M5 16l1.5-5a2 2 0 0 1 1.9-1.4h7.2A2 2 0 0 1 17.5 11L19 16" /><rect x="3" y="16" width="18" height="4" rx="1.5" /><path d="M7 18h.01M17 18h.01" /></>,
  briefcase: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18" /></>,
  bag: <><path d="M4 8h16l-1 12H5L4 8z" /><path d="M8 8V6a4 4 0 0 1 8 0v2" /></>,
}

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg className="mh-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {ICONS[name]}
    </svg>
  )
}

const CATEGORIES: Array<{ id: string; label: string; blurb: string; icon: IconName }> = [
  { id: 'education', label: 'Education & books', blurb: 'Textbooks, booklists, stationery', icon: 'book' },
  { id: 'construction', label: 'Construction', blurb: 'BOQs, materials, contractors', icon: 'building' },
  { id: 'medical', label: 'Medical supplies', blurb: 'Consumables and equipment', icon: 'medical' },
  { id: 'printing', label: 'Printing & branding', blurb: 'Print, signage, merchandise', icon: 'printer' },
  { id: 'hardware', label: 'Hardware', blurb: 'Tools, fixings, building hardware', icon: 'tool' },
  { id: 'office', label: 'Office & technology', blurb: 'Furniture, computers, equipment', icon: 'monitor' },
  { id: 'food', label: 'Food & hospitality', blurb: 'Catering, kitchen, supplies', icon: 'utensils' },
  { id: 'automotive', label: 'Automotive', blurb: 'Parts, fleet and servicing', icon: 'car' },
  { id: 'services', label: 'Professional services', blurb: 'Consulting, design, installation', icon: 'briefcase' },
  { id: 'retail', label: 'Retail & wholesale', blurb: 'Bulk goods for resale', icon: 'bag' },
]

const EXAMPLES = [
  { label: 'Source school textbooks', text: 'I need to source textbooks for Grade 4 to Grade 6 for about 300 learners. I will upload the booklist. Delivery to Nairobi before the next term starts.' },
  { label: 'Compare a construction BOQ', text: 'I have a bill of quantities for a two-storey office extension. I want quotations for the materials from suppliers who can deliver to Nakuru.' },
  { label: 'Find office equipment', text: 'We are setting up a new office for 20 people and need desks, chairs, laptops and a printer. Budget guide KSh 1.5 million.' },
  { label: 'Get quotations for medical supplies', text: 'Our clinic needs a monthly supply of gloves, syringes, dressings and basic consumables. Please quote for recurring delivery.' },
]

// Clearly labelled demonstration data: there is no public supplier directory API yet.
const SAMPLE_SUPPLIERS = [
  { name: 'Northfield Books & Stationery', category: 'Education & books', location: 'Nairobi' },
  { name: 'Lakeside Building Supplies', category: 'Construction', location: 'Kisumu' },
  { name: 'Meridian Medical Supplies', category: 'Medical supplies', location: 'Nairobi' },
  { name: 'Savannah Print Works', category: 'Printing & branding', location: 'Mombasa' },
  { name: 'Ironbridge Hardware', category: 'Hardware', location: 'Nakuru' },
  { name: 'Cobalt Office Systems', category: 'Office & technology', location: 'Nairobi' },
  { name: 'Harvest Table Catering Supplies', category: 'Food & hospitality', location: 'Eldoret' },
  { name: 'Summit Auto Parts', category: 'Automotive', location: 'Thika' },
]

const STEPS = [
  { title: 'Share your requirements', text: 'Describe what you need, upload a BOQ or booklist, or add a photo of a list.' },
  { title: 'We find relevant suppliers', text: 'iQuote looks for suppliers that match your items, location and timing.' },
  { title: 'Compare quotations', text: 'Review supplier offers side by side and choose with confidence.' },
]

const FLOW = [
  { title: 'You upload a document or list', text: 'A BOQ, booklist, spreadsheet, PDF or a photo of a handwritten list.' },
  { title: 'iQuote builds an item schedule', text: 'Items, quantities and units are organised into a structured list you can review.' },
  { title: 'Suppliers receive sourcing requests', text: 'Relevant suppliers are asked to quote for the items they can supply.' },
  { title: 'You compare the quotations', text: 'See prices and terms side by side, then decide.' },
]

const NAV = [
  { href: '#how-it-works', label: 'Explore' },
  { href: '#categories', label: 'Categories' },
  { href: '#suppliers', label: 'Suppliers' },
  { href: '#for-businesses', label: 'For businesses' },
]

const MAX_FILE_BYTES = 25 * 1024 * 1024
const MAX_FILES = 6

type PickedFile = { id: string; name: string; size: number; kind: 'document' | 'photo' }
type Notice = { tone: 'error' | 'info'; text: string } | null
type ChatMessage = { from: 'bot' | 'you'; text: string }

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function reducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' })
}

function initials(name: string) {
  return name.split(/\s+/).filter((word) => /^[A-Za-z]/.test(word)).slice(0, 2).map((word) => word[0].toUpperCase()).join('')
}

export default function MarketHome({ onSignIn, onListBusiness }: { onSignIn: () => void; onListBusiness: () => void }) {
  const uid = useId()
  const sourceRef = useRef<HTMLTextAreaElement>(null)
  const docInput = useRef<HTMLInputElement>(null)
  const photoInput = useRef<HTMLInputElement>(null)

  const [request, setRequest] = useState('')
  const [files, setFiles] = useState<PickedFile[]>([])
  const [category, setCategory] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [supplierQuery, setSupplierQuery] = useState('')
  const [profileNote, setProfileNote] = useState(false)

  const categoryLabel = CATEGORIES.find((item) => item.id === category)?.label ?? null

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuOpen])

  function focusSource() {
    scrollToId('source')
    window.setTimeout(() => sourceRef.current?.focus({ preventScroll: true }), reducedMotion() ? 0 : 350)
  }

  function addFiles(event: ChangeEvent<HTMLInputElement>, kind: PickedFile['kind']) {
    const picked = Array.from(event.target.files ?? [])
    event.target.value = '' // lets the same file be chosen again later
    if (picked.length === 0) return
    const tooBig = picked.filter((file) => file.size > MAX_FILE_BYTES)
    const usable = picked.filter((file) => file.size <= MAX_FILE_BYTES)
    setFiles((current) => {
      const room = Math.max(0, MAX_FILES - current.length)
      const added = usable.slice(0, room).map((file, index) => ({ id: `${Date.now()}-${index}-${file.name}`, name: file.name, size: file.size, kind }))
      return [...current, ...added]
    })
    if (tooBig.length > 0) setNotice({ tone: 'error', text: `${tooBig.map((file) => file.name).join(', ')} is larger than 25 MB and was not added.` })
    else if (files.length + usable.length > MAX_FILES) setNotice({ tone: 'error', text: `You can add up to ${MAX_FILES} files to one request.` })
    else setNotice(null)
  }

  async function pasteList() {
    try {
      const text = await navigator.clipboard.readText()
      if (!text.trim()) throw new Error('empty')
      setRequest((current) => (current.trim() ? `${current.trim()}\n${text.trim()}` : text.trim()))
      setNotice(null)
      sourceRef.current?.focus()
    } catch {
      sourceRef.current?.focus()
      setNotice({ tone: 'info', text: 'Your browser did not allow clipboard access. Click in the box and paste your list with Ctrl+V (or Cmd+V).' })
    }
  }

  function startSourcing(event: FormEvent) {
    event.preventDefault()
    if (!request.trim() && files.length === 0) {
      setNotice({ tone: 'error', text: 'Describe what you need, or add a document or photo, to begin.' })
      sourceRef.current?.focus()
      return
    }
    setNotice({
      tone: 'info',
      text: 'Preview only: sourcing is not connected yet, so nothing was uploaded, processed or sent to suppliers. Your request stays in this browser tab.',
    })
  }

  function chooseCategory(id: string) {
    setCategory(id)
    setNotice(null)
    focusSource()
  }

  function runSearch(event: FormEvent) {
    event.preventDefault()
    setSupplierQuery(query.trim())
    setMenuOpen(false)
    scrollToId('suppliers')
  }

  const visibleSuppliers = SAMPLE_SUPPLIERS.filter((supplier) => {
    const needle = supplierQuery.toLowerCase()
    return !needle || `${supplier.name} ${supplier.category} ${supplier.location}`.toLowerCase().includes(needle)
  })

  const searchField = (id: string) => (
    <form className="mh-search" role="search" onSubmit={runSearch}>
      <label className="mh-sr" htmlFor={id}>Search suppliers, products and services</label>
      <Icon name="search" size={18} />
      <input id={id} type="search" value={query} placeholder="Search suppliers, products, services" onChange={(event) => setQuery(event.target.value)} />
    </form>
  )

  return (
    <div className="mh">
      <a className="mh-skip" href="#source">Skip to sourcing</a>

      <header className="mh-header">
        <div className="mh-wrap mh-header-row">
          <a className="mh-brand" href="/" aria-label="iQuote Market home">
            <span className="mh-brand-mark" aria-hidden="true">iQ</span>
            <span className="mh-brand-name">iQuote<span className="mh-brand-sub">Market</span></span>
          </a>
          <div className="mh-header-search">{searchField(`${uid}-search`)}</div>
          <nav className="mh-nav" aria-label="Market">
            {NAV.map((item) => <a key={item.href} href={item.href} onClick={(event) => { event.preventDefault(); scrollToId(item.href.slice(1)) }}>{item.label}</a>)}
            <button type="button" className="mh-signin" onClick={onSignIn}>Sign in</button>
          </nav>
          <button type="button" className="mh-menu-button" aria-expanded={menuOpen} aria-controls={`${uid}-menu`} onClick={() => setMenuOpen((open) => !open)}>
            <Icon name={menuOpen ? 'x' : 'menu'} />
            <span className="mh-sr">{menuOpen ? 'Close menu' : 'Open menu'}</span>
          </button>
        </div>
        {menuOpen && (
          <div className="mh-mobile-menu" id={`${uid}-menu`}>
            <div className="mh-wrap">
              {searchField(`${uid}-search-mobile`)}
              <nav aria-label="Market (mobile)">
                {NAV.map((item) => <a key={item.href} href={item.href} onClick={(event) => { event.preventDefault(); setMenuOpen(false); scrollToId(item.href.slice(1)) }}>{item.label}</a>)}
                <button type="button" onClick={() => { setMenuOpen(false); onSignIn() }}>Sign in</button>
              </nav>
            </div>
          </div>
        )}
      </header>

      <main>
        <section className="mh-hero" aria-labelledby={`${uid}-h1`}>
          <div className="mh-wrap">
            <p className="mh-eyebrow">iQuote Market</p>
            <h1 id={`${uid}-h1`}>Tell us what you need.<span>We&rsquo;ll find who can supply it.</span></h1>
            <p className="mh-lede">Upload a BOQ, share a photo or describe your requirements. iQuote helps you find suppliers, request quotations and compare offers in one place.</p>

            <form className="mh-source" id="source" onSubmit={startSourcing} aria-label="New sourcing request">
              <div className="mh-source-head">
                <span>New sourcing request</span>
                <span className="mh-source-preview">Preview</span>
              </div>
              {categoryLabel && (
                <div className="mh-category-row">
                  <span>Category</span>
                  <button type="button" className="mh-chip" onClick={() => setCategory(null)} aria-label={`Remove category ${categoryLabel}`}>{categoryLabel}<Icon name="x" size={14} /></button>
                </div>
              )}
              <label className="mh-sr" htmlFor={`${uid}-request`}>Describe what you are looking to source</label>
              <textarea id={`${uid}-request`} ref={sourceRef} rows={5} value={request} placeholder="Describe what you're looking to source..." onChange={(event) => setRequest(event.target.value)} />
              {files.length > 0 && (
                <ul className="mh-files" aria-label="Selected files">
                  {files.map((file) => (
                    <li key={file.id}>
                      <Icon name={file.kind === 'photo' ? 'image' : 'file'} size={16} />
                      <span className="mh-file-name">{file.name}</span>
                      <span className="mh-file-size">{formatSize(file.size)}</span>
                      <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles((current) => current.filter((item) => item.id !== file.id))}><Icon name="x" size={14} /></button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mh-source-bar">
                <div className="mh-source-tools">
                  <button type="button" className="mh-tool" onClick={() => docInput.current?.click()}><Icon name="upload" size={18} />Upload document</button>
                  <button type="button" className="mh-tool" onClick={() => photoInput.current?.click()}><Icon name="image" size={18} />Add photo</button>
                  <button type="button" className="mh-tool" onClick={() => void pasteList()}><Icon name="clipboard" size={18} />Paste list</button>
                </div>
                <button type="submit" className="mh-primary">Start sourcing<Icon name="arrow" size={18} /></button>
              </div>
              <input ref={docInput} className="mh-hidden-input" type="file" multiple tabIndex={-1} aria-hidden="true"
                accept=".pdf,.xls,.xlsx,.csv,.doc,.docx,.txt,.png,.jpg,.jpeg,.webp,application/pdf,image/*"
                onChange={(event) => addFiles(event, 'document')} />
              <input ref={photoInput} className="mh-hidden-input" type="file" multiple tabIndex={-1} aria-hidden="true" accept="image/*"
                onChange={(event) => addFiles(event, 'photo')} />
              <div className="mh-notice-slot" role="status" aria-live="polite">
                {notice && <p className={`mh-notice mh-notice-${notice.tone}`}>{notice.text}</p>}
              </div>
            </form>

            <p className="mh-source-hint"><span>PDF, Excel, Word, images and more.</span><span>Start without creating an account.</span></p>

            <div className="mh-examples">
              <span>Try an example</span>
              <ul>
                {EXAMPLES.map((example) => (
                  <li key={example.label}>
                    <button type="button" onClick={() => { setRequest(example.text); setNotice(null); sourceRef.current?.focus() }}>{example.label}<Icon name="arrow" size={14} /></button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="mh-steps" id="how-it-works" aria-label="How sourcing works">
          <div className="mh-wrap">
            <ol>
              {STEPS.map((step, index) => (
                <li key={step.title}>
                  <span className="mh-step-no">{String(index + 1).padStart(2, '0')}</span>
                  <div><h2>{step.title}</h2><p>{step.text}</p></div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mh-section" id="categories" aria-labelledby={`${uid}-cat`}>
          <div className="mh-wrap">
            <header className="mh-section-head">
              <p className="mh-eyebrow">Explore</p>
              <h2 id={`${uid}-cat`}>Explore sourcing categories</h2>
              <p>Start from the kind of buying you do. Category-specific sourcing is being introduced step by step; choosing one starts a general request for now.</p>
            </header>
            <ul className="mh-categories">
              {CATEGORIES.map((item) => (
                <li key={item.id}>
                  <button type="button" aria-pressed={category === item.id} onClick={() => chooseCategory(item.id)}>
                    <span className="mh-cat-icon"><Icon name={item.icon} size={22} /></span>
                    <span className="mh-cat-text"><strong>{item.label}</strong><small>{item.blurb}</small></span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mh-section mh-section-tint" id="suppliers" aria-labelledby={`${uid}-sup`}>
          <div className="mh-wrap">
            <header className="mh-section-head">
              <p className="mh-eyebrow">Suppliers</p>
              <h2 id={`${uid}-sup`}>Discover suppliers</h2>
              <p>Businesses that supply products and services across Kenya, with the details a buyer needs at a glance.</p>
            </header>
            <p className="mh-demo-note"><strong>Demonstration listings.</strong> These sample businesses show how supplier profiles will look. They are not real or verified suppliers.</p>
            {supplierQuery && (
              <p className="mh-result-line" role="status">
                {visibleSuppliers.length === 0 ? `No sample suppliers match “${supplierQuery}”.` : `Showing ${visibleSuppliers.length} sample ${visibleSuppliers.length === 1 ? 'supplier' : 'suppliers'} for “${supplierQuery}”.`}
                <button type="button" onClick={() => { setSupplierQuery(''); setQuery('') }}>Clear search</button>
              </p>
            )}
            <ul className="mh-suppliers">
              {visibleSuppliers.map((supplier) => (
                <li key={supplier.name}>
                  <article>
                    <div className="mh-supplier-top">
                      <span className="mh-logo" aria-hidden="true">{initials(supplier.name)}</span>
                      <span className="mh-sample-tag">Sample</span>
                    </div>
                    <h3>{supplier.name}</h3>
                    <p className="mh-supplier-cat">{supplier.category}</p>
                    <p className="mh-supplier-loc"><Icon name="pin" size={15} />{supplier.location}</p>
                    <button type="button" className="mh-secondary" onClick={() => setProfileNote(true)}>View profile</button>
                  </article>
                </li>
              ))}
            </ul>
            <p className="mh-profile-note" role="status">{profileNote ? 'Supplier profiles are not available in this preview.' : ''}</p>
          </div>
        </section>

        <section className="mh-section" id="from-document" aria-labelledby={`${uid}-flow`}>
          <div className="mh-wrap">
            <header className="mh-section-head">
              <p className="mh-eyebrow">How iQuote works</p>
              <h2 id={`${uid}-flow`}>From a document to a decision</h2>
              <p>You bring the requirement. iQuote brings the suppliers and their quotations together.</p>
            </header>
            <ol className="mh-flow">
              <li>
                <div className="mh-visual" aria-hidden="true">
                  <div className="mh-doc">
                    <div className="mh-doc-name"><Icon name="file" size={15} />boq-phase-1.xlsx</div>
                    <i style={{ width: '92%' }} /><i style={{ width: '78%' }} /><i style={{ width: '85%' }} /><i style={{ width: '60%' }} />
                  </div>
                </div>
                <span className="mh-step-no">01</span><h3>{FLOW[0].title}</h3><p>{FLOW[0].text}</p>
              </li>
              <li>
                <div className="mh-visual" aria-hidden="true">
                  <table className="mh-mini-table">
                    <thead><tr><th>Item</th><th>Qty</th><th>Unit</th></tr></thead>
                    <tbody>
                      <tr><td>Cement 50 kg</td><td>120</td><td>bag</td></tr>
                      <tr><td>Y12 rebar</td><td>3</td><td>ton</td></tr>
                      <tr><td>River sand</td><td>8</td><td>trip</td></tr>
                    </tbody>
                  </table>
                </div>
                <span className="mh-step-no">02</span><h3>{FLOW[1].title}</h3><p>{FLOW[1].text}</p>
              </li>
              <li>
                <div className="mh-visual" aria-hidden="true">
                  <div className="mh-send">
                    {['A', 'B', 'C'].map((letter) => <div key={letter}><span>{letter}</span><i /><Icon name="send" size={14} /></div>)}
                  </div>
                </div>
                <span className="mh-step-no">03</span><h3>{FLOW[2].title}</h3><p>{FLOW[2].text}</p>
              </li>
              <li>
                <div className="mh-visual" aria-hidden="true">
                  <div className="mh-compare">
                    <div><b>A</b><span style={{ height: '62%' }} /></div>
                    <div className="is-best"><b>B</b><span style={{ height: '46%' }} /></div>
                    <div><b>C</b><span style={{ height: '70%' }} /></div>
                  </div>
                </div>
                <span className="mh-step-no">04</span><h3>{FLOW[3].title}</h3><p>{FLOW[3].text}</p>
              </li>
            </ol>
            <p className="mh-illustration-note">Illustration only. Nothing shown here is processed or sent in this preview.</p>
          </div>
        </section>

        <section className="mh-section mh-section-tint" id="for-businesses" aria-label="Get started">
          <div className="mh-wrap mh-cta-grid">
            <article className="mh-cta">
              <h2>I need to source</h2>
              <p>Let iQuote find the right suppliers and help you compare quotations.</p>
              <button type="button" className="mh-primary" onClick={focusSource}>Start sourcing<Icon name="arrow" size={18} /></button>
            </article>
            <article className="mh-cta">
              <h2>I supply products or services</h2>
              <p>Join iQuote Market and connect with customers actively looking for what you offer.</p>
              <button type="button" className="mh-outline" onClick={onListBusiness}>List your business<Icon name="arrow" size={18} /></button>
            </article>
          </div>
        </section>
      </main>

      <footer className="mh-footer">
        <div className="mh-wrap mh-footer-row">
          <div>
            <a className="mh-brand" href="/" aria-label="iQuote Market home"><span className="mh-brand-mark" aria-hidden="true">iQ</span><span className="mh-brand-name">iQuote<span className="mh-brand-sub">Market</span></span></a>
            <p>iQuote Market is in preview. Features shown here are not all live yet.</p>
          </div>
          <nav aria-label="Footer">
            {NAV.map((item) => <a key={item.href} href={item.href} onClick={(event) => { event.preventDefault(); scrollToId(item.href.slice(1)) }}>{item.label}</a>)}
            <button type="button" onClick={onSignIn}>Sign in</button>
            <a href="/">iQuote for business</a>
          </nav>
        </div>
      </footer>

      <AskIquote onUseText={(text) => { setRequest((current) => (current.trim() ? `${current.trim()}\n${text}` : text)); setNotice(null); focusSource() }} />
    </div>
  )
}

function AskIquote({ onUseText }: { onUseText: (text: string) => void }) {
  const uid = useId()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([{ from: 'bot', text: 'Hello. What are you looking to source?' }])
  const launcher = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const log = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    input.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); launcher.current?.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }) }, [messages, open])

  function send(text: string) {
    const clean = text.trim()
    if (!clean) return
    setMessages((current) => [
      ...current,
      { from: 'you', text: clean },
      { from: 'bot', text: 'This is a demonstration, so I can’t search or contact suppliers yet. When sourcing launches, this is where you will describe what you need. For now, you can add your request to the sourcing box.' },
    ])
    setDraft('')
  }

  const lastYou = [...messages].reverse().find((message) => message.from === 'you')?.text

  return (
    <div className="mh-assistant">
      {open && (
        <section className="mh-assistant-panel" role="dialog" aria-modal="false" aria-labelledby={`${uid}-title`}>
          <header>
            <div><h2 id={`${uid}-title`}>Ask iQuote</h2><p>Demonstration only</p></div>
            <button type="button" aria-label="Close Ask iQuote" onClick={() => { setOpen(false); launcher.current?.focus() }}><Icon name="x" size={18} /></button>
          </header>
          <div className="mh-chat-log" ref={log} role="log" aria-live="polite">
            {messages.map((message, index) => <p key={index} className={`mh-msg mh-msg-${message.from}`}>{message.text}</p>)}
            {lastYou && <button type="button" className="mh-msg-action" onClick={() => { onUseText(lastYou); setOpen(false) }}>Add my message to the sourcing box<Icon name="arrow" size={14} /></button>}
          </div>
          <div className="mh-chat-examples">
            {EXAMPLES.slice(0, 3).map((example) => <button type="button" key={example.label} onClick={() => send(example.label)}>{example.label}</button>)}
          </div>
          <form onSubmit={(event) => { event.preventDefault(); send(draft) }}>
            <label className="mh-sr" htmlFor={`${uid}-input`}>Message Ask iQuote</label>
            <input id={`${uid}-input`} ref={input} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Type what you want to source" autoComplete="off" />
            <button type="submit" aria-label="Send message"><Icon name="send" size={18} /></button>
          </form>
        </section>
      )}
      <button type="button" ref={launcher} className="mh-assistant-launcher" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <Icon name="chat" size={20} /><span>Ask iQuote</span>
      </button>
    </div>
  )
}
