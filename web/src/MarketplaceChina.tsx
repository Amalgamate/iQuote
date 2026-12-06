import { useState } from 'react'
import './Marketplace.css'
import MarketplaceTopNav from './MarketplaceTopNav'
import PublicFooter from './PublicFooter'

/**
 * China sourcing lane at `/marketplace/china`.
 *
 * Deliberately a waitlist, not a pretend product. The China lane cannot be honest
 * until the origin fields from CROSS_BORDER_SOURCING_PLAN.md §9 are live — without
 * them a "landed cost" would be an invented number, which is exactly the thing that
 * plan exists to stop. So this page collects interest and says so plainly.
 */

const INTEREST_KEY = 'iquote_china_lane_interest'

type Status = 'idle' | 'saving' | 'saved' | 'error'

export default function MarketplaceChina() {
  const [email, setEmail] = useState('')
  const [volume, setVolume] = useState('')
  const [categories, setCategories] = useState<string[]>([])
  const [status, setStatus] = useState<Status>(() => (localStorage.getItem(INTEREST_KEY) ? 'saved' : 'idle'))
  const [message, setMessage] = useState('')

  const toggle = (value: string) =>
    setCategories((current) => (current.includes(value) ? current.filter((item) => item !== value) : [...current, value]))

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!email.trim()) return
    setStatus('saving')
    try {
      // Local only for now: there is no allowlist table yet, and inventing one
      // before the schema work would create data nobody can act on.
      localStorage.setItem(INTEREST_KEY, JSON.stringify({ email: email.trim(), volume, categories, savedAt: new Date().toISOString() }))
      setStatus('saved')
    } catch {
      setStatus('error')
      setMessage('Could not save your details in this browser. Please try again.')
    }
  }

  return (
    <div className="mh-root">
      <MarketplaceTopNav />
      <main className="china-main">
        <div className="china-hero">
          <span className="china-badge">Coming soon</span>
          <h1 className="china-title">Source from China, with the landed cost you can check.</h1>
          <p className="china-body">
            iQuote can already carry a Chinese supplier's quote to a buyer here. What it cannot yet do is make
            that quote comparable to a local one — freight, duty, clearing and last-mile have to be visible line by
            line, not folded into a single number nobody can audit.
          </p>

          <ul className="china-points">
            <li><strong>Declared inputs only.</strong> Factory price, freight, duty and agent fee each shown separately, with the exchange rate used and the date it was taken.</li>
            <li><strong>A local party who is accountable.</strong> Sourcing runs through an agent with a verified profile, not an unverified overseas contact.</li>
            <li><strong>Allowed categories only.</strong> Books, stationery, hardware, electronics, uniforms and printing. Not restricted or counterfeit goods.</li>
          </ul>

          {status === 'saved' ? (
            <div className="china-saved">
              <p>Thanks — you are on the list. We will write to you when the China lane opens, with the categories you picked.</p>
              <a href="/marketplace">← Back to the marketplace</a>
            </div>
          ) : (
            <form className="china-form" onSubmit={submit}>
              <p className="china-form-title">Tell us what you would source</p>
              <label>
                Work email
                <input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.co.ke" />
              </label>
              <label>
                Typical order value or volume <span className="china-optional">optional</span>
                <input value={volume} onChange={(event) => setVolume(event.target.value)} placeholder="e.g. 500 copies, or USD 3,000 per shipment" />
              </label>
              <fieldset className="china-cats">
                <legend>Categories you would source</legend>
                {['Books and stationery', 'Hardware and tools', 'Electronics', 'Uniforms and apparel', 'Printing and packaging'].map((item) => (
                  <label key={item} className="china-cat">
                    <input type="checkbox" checked={categories.includes(item)} onChange={() => toggle(item)} />
                    {item}
                  </label>
                ))}
              </fieldset>
              {status === 'error' && <p className="china-error" role="alert">{message}</p>}
              <button type="submit" className="china-submit" disabled={status === 'saving' || !email.trim()}>
                {status === 'saving' ? 'Saving…' : 'Join the waitlist'}
              </button>
              <p className="china-fineprint">Stored in this browser until the waitlist opens. No marketing email until then.</p>
            </form>
          )}
        </div>
      </main>

      <PublicFooter market />
    </div>
  )
}
