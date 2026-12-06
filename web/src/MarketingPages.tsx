import { useEffect, type CSSProperties, type ReactNode } from 'react'
import './MarketingPages.css'
import { useScopeCatalogue, type Industry, type ScopeCatalogueState } from './useScopeCatalogue'

// The industry list is live (GET /api/public/scopes), not hardcoded here.
const skeletonStyle: CSSProperties = { display: 'block', minHeight: 64, borderRadius: 12, background: '#D8E4F2', opacity: 0.5 }

function IndustrySkeleton() {
  return <div className="industry-card-grid" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <span key={index} style={skeletonStyle} />)}</div>
}

/** Home-page industry links: featured live scopes, with honest loading and error states. */
export function FeaturedIndustryLinks() {
  const state = useScopeCatalogue()
  if (state.status === 'loading') return <div className="home-industry-links" aria-hidden="true">{Array.from({ length: 8 }, (_, index) => <span key={index} style={skeletonStyle} />)}</div>
  if (state.status === 'error') return <div className="home-industry-links"><a href="/industries">Browse all industries<i>↗</i></a></div>
  const supplierScopes = state.data.scopes.filter((scope) => scope.audience === 'supplier')
  const featured = supplierScopes.filter((scope) => scope.featured)
  const shown = (featured.length ? featured : supplierScopes).slice(0, 8)
  return <div className="home-industry-links">{shown.map((industry) => <a href={`/industries/${industry.slug}`} key={industry.slug}><span>{industry.icon}</span>{industry.name}<i>↗</i></a>)}<a href="/industries">All industries<i>↗</i></a></div>
}

const valueCards = [
  { number: '01', title: 'Shape the quote around the job', text: 'Add the line items, quantities, pricing, tax, notes, and terms that make sense for your work.' },
  { number: '02', title: 'Send one clear customer link', text: 'Share a branded quote for review and approval without chasing attachments across channels.' },
  { number: '03', title: 'Keep the next step visible', text: 'Track responses and move accepted work into invoices, jobs, or payment follow-up in your workspace.' },
]

function Brand() {
  return <a href="/about" className="site-brand" aria-label="iQuote home"><span className="site-brand-mark">iQ</span><span className="site-brand-word">i<span className="site-brand-q">Q</span>uote<span className="site-brand-dot">.</span></span></a>
}

function SiteHeader() {
  return <header className="site-header marketing-pages-header">
    <Brand />
    <nav className="site-nav" aria-label="Main navigation"><a href="/industries">Industries</a><a href="/features">Features</a><a href="/how-it-works">How it works</a><a href="/marketplace">iQuote Market</a></nav>
    <div className="site-header-actions"><a className="site-login" href="/business?screen=login">Sign in</a><a className="site-cta site-cta-small" href="/business?screen=signup">Start your trial <span>↗</span></a></div>
  </header>
}

function SiteFooter() {
  return <footer className="site-footer marketing-pages-footer"><Brand /><span>Quoting for the work your business does.</span><nav aria-label="Footer navigation"><a href="/industries">Industries</a><a href="/features">Features</a><a href="/marketplace">iQuote Market</a></nav><small>© iQuote</small></footer>
}

function PageFrame({ children, title, description }: { children: ReactNode; title: string; description: string }) {
  useEffect(() => {
    document.title = `${title} | iQuote`
    const descriptionMeta = document.querySelector('meta[name="description"]')
    if (descriptionMeta) descriptionMeta.setAttribute('content', description)
    return () => { document.title = 'iQuote' }
  }, [title, description])

  return <div className="site-page marketing-pages"><SiteHeader /><main>{children}</main><SiteFooter /></div>
}

function ActionPanel() {
  return <section className="marketing-action-panel"><div><p className="site-kicker">YOUR WORK, YOUR WAY</p><h2>Make the next quote easier to say yes to.</h2><p>Set up a workspace for your business and build quotes around the work you do.</p></div><a className="site-cta" href="/business?screen=signup">Create your workspace <span>↗</span></a></section>
}

function IndustryDirectory({ state }: { state: ScopeCatalogueState }) {
  const industries = state.status === 'ready' ? state.data.scopes : []
  const groups = [...new Set(industries.map((item) => item.group))]
  return <PageFrame title="Industries" description="Explore how iQuote supports quoting across trades, services, retail, supply, projects, and more.">
    <section className="marketing-page-hero industry-index-hero"><div className="marketing-page-hero-copy"><p className="site-kicker"><span className="kicker-rule" /> ONE QUOTE WORKSPACE · MANY KINDS OF WORK</p><h1>Built for the work <em>your business does.</em></h1><p>From plumbing call-outs and construction jobs to retail supply, catering, and school orders, create a quote that fits the work in front of you.</p><div className="marketing-page-actions"><a className="site-cta" href="/business?screen=signup">Start your workspace <span>↗</span></a><a className="marketing-inline-link" href="/features">Explore features <span>→</span></a></div><p className="marketing-page-hint">These are examples, not limits. Use iQuote for almost any business that prices work, products, services, or projects.</p></div><div className="industry-index-highlight"><small>ONE FLEXIBLE QUOTE</small><strong>Scope.<br />Items.<br />Price.<br />Next step.</strong><span>Adapt the detail to fit each customer and job.</span></div></section>
    <section className="industry-directory content-width"><div className="marketing-section-heading"><p className="site-kicker">FIND YOUR KIND OF WORK</p><h2>One workspace. <em>Many industries.</em></h2><p>Choose a starting point to see practical examples. You can use the same flexible quote tools for work outside these categories too.</p></div>{state.status === 'loading' && <IndustrySkeleton />}{state.status === 'error' && <p className="marketing-page-hint">We couldn’t load the industry list just now. Please refresh to try again.</p>}{groups.map((group) => <div className="industry-group" key={group}><h3>{group}</h3><div className="industry-card-grid">{industries.filter((industry) => industry.group === group).map((industry) => <a className="industry-directory-card" href={`/industries/${industry.slug}`} key={industry.slug}><span className="industry-card-icon" aria-hidden="true">{industry.icon}</span><span className="industry-card-copy"><strong>{industry.name}</strong><small>{industry.summary}</small></span><span className="industry-card-arrow" aria-hidden="true">↗</span></a>)}</div></div>)}</section>
    <ActionPanel />
  </PageFrame>
}

function IndustryDetail({ industry, all }: { industry: Industry; all: Industry[] }) {
  const institution = industry.audience === 'institution'
  const others = all.filter((item) => item.slug !== industry.slug)
  const related = [...others.filter((item) => item.group === industry.group), ...others.filter((item) => item.group !== industry.group)].slice(0, 4)
  return <PageFrame title={industry.name} description={`${industry.summary} See how iQuote helps ${industry.name.toLowerCase()} businesses prepare and share clear quotes.`}>
    <section className="industry-detail-hero marketing-page-hero"><div className="marketing-page-hero-copy"><p className="marketing-breadcrumb"><a href="/industries">Industries</a><span> / </span>{industry.name}</p><p className="site-kicker"><span className="kicker-rule" /> {institution ? 'IQUOTE FOR INSTITUTIONS' : `IQUOTE FOR ${industry.group.toUpperCase()}`}</p><h1>{institution ? 'Sourcing for' : 'Quoting for'} <em>{industry.name.toLowerCase()}.</em></h1><p>{industry.summary} {institution ? 'Raise the request, compare supplier quotes, and keep the approval on record.' : 'Build each quote from the actual scope, products, or service your customer needs.'}</p><a className="site-cta" href="/business?screen=signup">Create your workspace <span>↗</span></a></div><article className="industry-quote-sample"><div className="industry-quote-top"><span>QUOTE EXAMPLE</span><span>PREVIEW</span></div><small>PROJECT / REQUEST</small><h2>{industry.quote.split(' · ')[0]}</h2><p>{industry.quote.split(' · ').slice(1).join(' · ')}</p><div className="industry-quote-lines"><span>Scope and item details</span><i /><span>Quantity, rate, and amount</span><i /><span>Terms and next steps</span></div><div className="industry-quote-total"><span>Clear, itemised pricing</span><b>Prepared for your customer</b></div><div className="industry-quote-link">One link to review and respond <span>↗</span></div></article></section>
    <section className="industry-detail-body content-width"><div className="industry-use-cases"><div className="marketing-section-heading"><p className="site-kicker">EXAMPLES FOR {industry.name.toUpperCase()}</p><h2>Start with the details that <em>matter on the job.</em></h2><p>Quotes can be tailored to the request; these examples show the kinds of work you can organise.</p></div><div className="industry-use-case-list">{industry.examples.map((item, index) => <article key={item}><span>0{index + 1}</span><h3>{item}</h3><p>{institution ? 'Describe what is needed, the quantities and timing, and who must approve it.' : 'Set out what is included, the quantities or time involved, and how the customer can move forward.'}</p></article>)}</div></div><aside className="industry-shared-tools"><p className="site-kicker">SAME CORE WORKSPACE</p><h2>More than a document.</h2><p>Use one workspace to prepare and send quotes, track customer decisions, and keep invoicing and follow-through connected.</p><ul><li>Branded quotes and line items</li><li>Shareable customer review links</li><li>Approval and status tracking</li><li>Invoices and payment records</li><li>Optional jobs and team workflows</li></ul><a href="/features">See all features <span>↗</span></a></aside></section>
    <section className="industry-related content-width"><div className="marketing-section-heading"><p className="site-kicker">EXPLORE OTHER WORK</p><h2>It works across <em>industries.</em></h2></div><div className="industry-related-grid">{related.map((item) => <a href={`/industries/${item.slug}`} key={item.slug}><span>{item.icon}</span><b>{item.name}</b><i>↗</i></a>)}</div></section><ActionPanel />
  </PageFrame>
}

function FeaturesPage() {
  return <PageFrame title="Features" description="Create branded quotes, share review links, track approval, and keep invoicing and customer follow-through in iQuote.">
    <section className="marketing-page-hero"><div className="marketing-page-hero-copy"><p className="site-kicker"><span className="kicker-rule" /> ONE WORKSPACE FROM PRICE TO FOLLOW-UP</p><h1>Every quote has a <em>next step.</em></h1><p>Create a clear offer, send it as a customer-friendly link, and keep the response connected to the rest of your work.</p><a className="site-cta" href="/business?screen=signup">Start your trial <span>↗</span></a></div><div className="feature-hero-note"><span>01 — PREPARE</span><b>Your scope, line items, pricing, and terms.</b><span>02 — SHARE</span><b>One link for your customer to review.</b><span>03 — FOLLOW THROUGH</span><b>Approval, invoice, and next actions together.</b></div></section>
    <section className="marketing-feature-list content-width"><div className="marketing-section-heading"><p className="site-kicker">MADE FOR A REAL CUSTOMER CONVERSATION</p><h2>Useful from the first <em>draft to the final yes.</em></h2><p>Tools that support product sales, services, project work, and repeat customer orders.</p></div><div className="marketing-value-grid">{valueCards.map((card) => <article key={card.number}><span>{card.number}</span><h3>{card.title}</h3><p>{card.text}</p></article>)}</div><div className="marketing-capability-grid"><article><span>↗</span><h3>Quote and share</h3><p>Build a branded document with line items and send a secure link customers can open on their phone.</p></article><article><span>✓</span><h3>Review and approve</h3><p>Keep customer decisions visible and make it easy to continue from an accepted quote.</p></article><article><span>▤</span><h3>Invoice and record</h3><p>Create invoices and keep payment records alongside the customer and quote history.</p></article><article><span>◷</span><h3>Manage ongoing work</h3><p>Growth and Team plans add jobs, payment collection, reporting, and team collaboration options.</p></article><article><span>⌕</span><h3>Source through iQuote Market</h3><p>Post requests and compare proposals from verified businesses on iQuote Market.</p><a href="/marketplace">Explore iQuote Market ↗</a></article><article><span>✳</span><h3>Make it yours</h3><p>Set your business details, quote defaults, logo, and document appearance for a more consistent customer experience.</p></article></div></section><ActionPanel />
  </PageFrame>
}

function HowItWorksPage() {
  const steps = [
    { id: '01', title: 'Set up your business workspace', text: 'Add your business details, currency, contact information, and brand. Start with a blank quote and adapt as you go.' },
    { id: '02', title: 'Build the quote for this customer', text: 'Describe the work or products, add quantities and prices, then include the terms and notes the customer needs.' },
    { id: '03', title: 'Share one review link', text: 'Send your customer a secure link. They can review the quote and respond from their phone without opening an attachment.' },
    { id: '04', title: 'Keep the decision moving', text: 'Track the response in your workspace. When work is accepted, continue with invoicing and the next steps your plan supports.' },
  ]
  return <PageFrame title="How it works" description="Learn how iQuote helps businesses prepare a quote, share it with customers, track the decision, and follow through.">
    <section className="marketing-page-hero"><div className="marketing-page-hero-copy"><p className="site-kicker"><span className="kicker-rule" /> A CLEARER CUSTOMER JOURNEY</p><h1>From a request to a <em>clear yes.</em></h1><p>iQuote keeps the quote and the conversation around it in one place, so customers know what they are approving and your team knows what happens next.</p><a className="site-cta" href="/business?screen=signup">Try iQuote free <span>↗</span></a></div><div className="how-it-works-visual"><div className="how-work-pill">YOUR BUSINESS</div><div className="how-work-step"><span>1</span><div><b>Prepare a quote</b><small>Scope · items · price</small></div></div><div className="how-work-connector"/><div className="how-work-step"><span>2</span><div><b>Share a link</b><small>Customer review</small></div></div><div className="how-work-connector"/><div className="how-work-step"><span>3</span><div><b>Continue the work</b><small>Decision · invoice · follow-up</small></div></div><div className="how-work-pill how-work-pill-customer">YOUR CUSTOMER</div></div></section>
    <section className="how-steps-section content-width"><div className="marketing-section-heading"><p className="site-kicker">HOW IT WORKS</p><h2>Four steps. <em>One connected workflow.</em></h2></div><div className="how-steps-grid">{steps.map((step) => <article key={step.id}><span>{step.id}</span><h3>{step.title}</h3><p>{step.text}</p></article>)}</div></section><section className="industry-bridge"><p className="site-kicker">FOR PRODUCT, SERVICE, AND PROJECT WORK</p><h2>Make the workflow fit <em>your industry.</em></h2><p>Use your own item names, units, scope, and terms. iQuote works for almost any business that needs to price and present work to a customer.</p><a href="/industries">Browse industry examples <span>↗</span></a></section><ActionPanel />
  </PageFrame>
}

function IndustriesRoute({ pathname }: { pathname: string }) {
  const state = useScopeCatalogue()
  const slug = pathname.replace(/^\/industries\//, '').replace(/\/$/, '')
  const isDetailPath = pathname !== '/industries' && slug !== ''
  const legacyTarget = state.status === 'ready' && isDetailPath ? state.data.legacySlugs[slug] : undefined
  useEffect(() => {
    if (legacyTarget) window.location.replace(`/industries/${legacyTarget}`)
  }, [legacyTarget])

  if (isDetailPath && state.status === 'loading') {
    return <PageFrame title="Industries" description="Explore how iQuote supports quoting across trades, services, retail, supply, projects, and more."><section className="industry-directory content-width"><IndustrySkeleton /></section></PageFrame>
  }
  if (isDetailPath && state.status === 'ready') {
    const industry = state.data.scopes.find((item) => item.slug === slug)
    if (industry) return <IndustryDetail industry={industry} all={state.data.scopes} />
  }
  return <IndustryDirectory state={state} />
}

export default function MarketingPages({ pathname }: { pathname: string }) {
  if (pathname === '/features') return <FeaturesPage />
  if (pathname === '/how-it-works') return <HowItWorksPage />
  return <IndustriesRoute pathname={pathname} />
}
