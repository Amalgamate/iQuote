import { useEffect, type ReactNode } from 'react'
import './MarketingPages.css'

type Industry = {
  slug: string
  name: string
  group: string
  summary: string
  examples: string[]
  quote: string
  icon: string
}

export const industryCards: Industry[] = [
  { slug: 'construction', name: 'Construction & contracting', group: 'Build & maintain', icon: '⌂', summary: 'Price projects with clear scopes, materials, labour, milestones, and payment terms.', examples: ['Renovation and fit-out works', 'Material supply and installation', 'Repairs, maintenance, and site work'], quote: 'Bathroom renovation · tiles, plumbing, labour, and waste removal' },
  { slug: 'plumbing', name: 'Plumbing & water services', group: 'Build & maintain', icon: '◉', summary: 'Quote installations, repairs, maintenance visits, and supply lists with the right detail.', examples: ['Pipework and fittings', 'Leak detection and repair', 'Water tanks, pumps, and heaters'], quote: 'Water tank installation · 2,000 L tank, pump, fittings, labour' },
  { slug: 'electrical-solar', name: 'Electrical & solar', group: 'Build & maintain', icon: 'ϟ', summary: 'Show equipment, wiring, installation, testing, and handover as one customer-ready quote.', examples: ['Electrical repairs and rewiring', 'Solar and backup systems', 'Lighting and security installation'], quote: 'Backup power · inverter, batteries, cabling, setup' },
  { slug: 'cleaning-facilities', name: 'Cleaning & facilities', group: 'Build & maintain', icon: '✳', summary: 'Set out recurring or one-off services, property size, visit frequency, and what is included.', examples: ['Home and office cleaning', 'Deep cleaning and move-outs', 'Landscaping and pest control'], quote: 'Office cleaning · 3 visits weekly, supplies included' },
  { slug: 'professional-services', name: 'Professional services', group: 'Expertise & projects', icon: '▤', summary: 'Make consulting, legal, accounting, training, and advisory scopes easier to review and approve.', examples: ['Consulting and advisory', 'Accounting and legal work', 'Training and implementation'], quote: 'Finance review · discovery, analysis, and final report' },
  { slug: 'creative-media', name: 'Creative & media', group: 'Expertise & projects', icon: '✳', summary: 'Break creative work into deliverables, rounds, production costs, and usage terms.', examples: ['Brand and graphic design', 'Photography and video', 'Marketing and content campaigns'], quote: 'Product campaign · art direction, shoot, edits, usage' },
  { slug: 'information-technology', name: 'IT & technology', group: 'Expertise & projects', icon: '⌘', summary: 'Separate software, devices, setup, support, and ongoing service in one quote.', examples: ['Software and web projects', 'Device supply and setup', 'Network support and managed IT'], quote: 'Office network · router, access points, setup, support' },
  { slug: 'events-hospitality', name: 'Events & hospitality', group: 'Serve & supply', icon: '✦', summary: 'Present packages, guest counts, service dates, venue requirements, and optional extras.', examples: ['Catering and food service', 'Event planning and rentals', 'Accommodation and venue packages'], quote: 'Corporate event · catering for 80, equipment, service' },
  { slug: 'retail-wholesale', name: 'Retail & wholesale', group: 'Serve & supply', icon: '▦', summary: 'Turn customer product lists into itemised offers with quantities, variants, and delivery.', examples: ['General and specialist retail', 'Wholesale and distribution', 'Hardware and building supplies'], quote: 'Site supplies · tools, safety gear, delivery' },
  { slug: 'education-supplies', name: 'Education & school suppliers', group: 'Serve & supply', icon: '▱', summary: 'Prepare clear supply quotations for schools, institutions, and education projects.', examples: ['Books and stationery', 'School furniture and equipment', 'Training and education services'], quote: 'Classroom pack · exercise books, pens, rulers, 30 learners' },
  { slug: 'health-wellness', name: 'Health & wellness', group: 'Serve & supply', icon: '✚', summary: 'Quote approved supplies, equipment, wellness packages, and service plans with item detail.', examples: ['Medical and laboratory supplies', 'Fitness and wellness services', 'Health equipment and maintenance'], quote: 'Clinic restock · gloves, dressings, disinfectant' },
  { slug: 'beauty-personal-care', name: 'Beauty & personal care', group: 'Serve & supply', icon: '✿', summary: 'Share service packages, product orders, event bookings, and treatment plans.', examples: ['Salon and barbershop services', 'Beauty products and supplies', 'Wedding and occasion packages'], quote: 'Bridal preparation · trial, styling, makeup, travel' },
  { slug: 'automotive-transport', name: 'Automotive & transport', group: 'Move & operate', icon: '↗', summary: 'Show parts, labour, diagnostics, fleet services, or transport requirements clearly.', examples: ['Vehicle repair and servicing', 'Parts and tyre supply', 'Fleet and delivery services'], quote: 'Vehicle service · filters, oil, inspection, labour' },
  { slug: 'property-real-estate', name: 'Property & real estate', group: 'Move & operate', icon: '⌂', summary: 'Quote property repairs, inspections, management, staging, and improvement work.', examples: ['Property maintenance', 'Inspections and valuations', 'Staging and property services'], quote: 'Rental turnover · paint touch-up, cleaning, minor repairs' },
  { slug: 'manufacturing', name: 'Manufacturing & fabrication', group: 'Move & operate', icon: '⚙', summary: 'Detail made-to-order products, specifications, setup, finishing, and delivery.', examples: ['Custom fabrication', 'Furniture and joinery', 'Production runs and packaging'], quote: 'Custom shelving · dimensions, timber, finish, delivery' },
  { slug: 'agriculture', name: 'Agriculture & agri-services', group: 'Move & operate', icon: '❋', summary: 'Prepare quotations for farm inputs, equipment, produce, and field services.', examples: ['Farm inputs and equipment', 'Irrigation and installation', 'Produce supply and logistics'], quote: 'Drip irrigation · lines, connectors, filter, installation' },
]

const valueCards = [
  { number: '01', title: 'Shape the quote around the job', text: 'Add the line items, quantities, pricing, tax, notes, and terms that make sense for your work.' },
  { number: '02', title: 'Send one clear customer link', text: 'Share a branded quote for review and approval without chasing attachments across channels.' },
  { number: '03', title: 'Keep the next step visible', text: 'Track responses and move accepted work into invoices, jobs, or payment follow-up in your workspace.' },
]

function Brand() {
  return <a href="/" className="site-brand" aria-label="iQuote home"><span className="site-brand-mark">iQ</span><span className="site-brand-word">i<span className="site-brand-q">Q</span>uote<span className="site-brand-dot">.</span></span></a>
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

function IndustryDirectory() {
  const groups = [...new Set(industryCards.map((item) => item.group))]
  return <PageFrame title="Industries" description="Explore how iQuote supports quoting across trades, services, retail, supply, projects, and more.">
    <section className="marketing-page-hero industry-index-hero"><div className="marketing-page-hero-copy"><p className="site-kicker"><span className="kicker-rule" /> ONE QUOTE WORKSPACE · MANY KINDS OF WORK</p><h1>Built for the work <em>your business does.</em></h1><p>From plumbing call-outs and construction jobs to consulting, retail supply, and school orders, create a quote that fits the work in front of you.</p><div className="marketing-page-actions"><a className="site-cta" href="/business?screen=signup">Start your workspace <span>↗</span></a><a className="marketing-inline-link" href="/features">Explore features <span>→</span></a></div><p className="marketing-page-hint">These are examples, not limits. Use iQuote for almost any business that prices work, products, services, or projects.</p></div><div className="industry-index-highlight"><small>ONE FLEXIBLE QUOTE</small><strong>Scope.<br />Items.<br />Price.<br />Next step.</strong><span>Adapt the detail to fit each customer and job.</span></div></section>
    <section className="industry-directory content-width"><div className="marketing-section-heading"><p className="site-kicker">FIND YOUR KIND OF WORK</p><h2>One workspace. <em>Many industries.</em></h2><p>Choose a starting point to see practical examples. You can use the same flexible quote tools for work outside these categories too.</p></div>{groups.map((group) => <div className="industry-group" key={group}><h3>{group}</h3><div className="industry-card-grid">{industryCards.filter((industry) => industry.group === group).map((industry) => <a className="industry-directory-card" href={`/industries/${industry.slug}`} key={industry.slug}><span className="industry-card-icon" aria-hidden="true">{industry.icon}</span><span className="industry-card-copy"><strong>{industry.name}</strong><small>{industry.summary}</small></span><span className="industry-card-arrow" aria-hidden="true">↗</span></a>)}</div></div>)}</section>
    <ActionPanel />
  </PageFrame>
}

function IndustryDetail({ industry }: { industry: Industry }) {
  return <PageFrame title={industry.name} description={`${industry.summary} See how iQuote helps ${industry.name.toLowerCase()} businesses prepare and share clear quotes.`}>
    <section className="industry-detail-hero marketing-page-hero"><div className="marketing-page-hero-copy"><p className="marketing-breadcrumb"><a href="/industries">Industries</a><span> / </span>{industry.name}</p><p className="site-kicker"><span className="kicker-rule" /> IQUOTE FOR {industry.group.toUpperCase()}</p><h1>Quoting for <em>{industry.name.toLowerCase()}.</em></h1><p>{industry.summary} Build each quote from the actual scope, products, or service your customer needs.</p><a className="site-cta" href="/business?screen=signup">Create your workspace <span>↗</span></a></div><article className="industry-quote-sample"><div className="industry-quote-top"><span>QUOTE EXAMPLE</span><span>PREVIEW</span></div><small>PROJECT / REQUEST</small><h2>{industry.quote.split(' · ')[0]}</h2><p>{industry.quote.split(' · ').slice(1).join(' · ')}</p><div className="industry-quote-lines"><span>Scope and item details</span><i /><span>Quantity, rate, and amount</span><i /><span>Terms and next steps</span></div><div className="industry-quote-total"><span>Clear, itemised pricing</span><b>Prepared for your customer</b></div><div className="industry-quote-link">One link to review and respond <span>↗</span></div></article></section>
    <section className="industry-detail-body content-width"><div className="industry-use-cases"><div className="marketing-section-heading"><p className="site-kicker">EXAMPLES FOR {industry.name.toUpperCase()}</p><h2>Start with the details that <em>matter on the job.</em></h2><p>Quotes can be tailored to the request; these examples show the kinds of work you can organise.</p></div><div className="industry-use-case-list">{industry.examples.map((item, index) => <article key={item}><span>0{index + 1}</span><h3>{item}</h3><p>Set out what is included, the quantities or time involved, and how the customer can move forward.</p></article>)}</div></div><aside className="industry-shared-tools"><p className="site-kicker">SAME CORE WORKSPACE</p><h2>More than a document.</h2><p>Use one workspace to prepare and send quotes, track customer decisions, and keep invoicing and follow-through connected.</p><ul><li>Branded quotes and line items</li><li>Shareable customer review links</li><li>Approval and status tracking</li><li>Invoices and payment records</li><li>Optional jobs and team workflows</li></ul><a href="/features">See all features <span>↗</span></a></aside></section>
    <section className="industry-related content-width"><div className="marketing-section-heading"><p className="site-kicker">EXPLORE OTHER WORK</p><h2>It works across <em>industries.</em></h2></div><div className="industry-related-grid">{industryCards.filter((item) => item.slug !== industry.slug).slice(0, 4).map((item) => <a href={`/industries/${item.slug}`} key={item.slug}><span>{item.icon}</span><b>{item.name}</b><i>↗</i></a>)}</div></section><ActionPanel />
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

export default function MarketingPages({ pathname }: { pathname: string }) {
  if (pathname === '/industries') return <IndustryDirectory />
  if (pathname === '/features') return <FeaturesPage />
  if (pathname === '/how-it-works') return <HowItWorksPage />
  const slug = pathname.replace(/^\/industries\//, '').replace(/\/$/, '')
  const industry = industryCards.find((item) => item.slug === slug)
  return industry ? <IndustryDetail industry={industry} /> : <IndustryDirectory />
}
