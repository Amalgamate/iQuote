import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { apiRequest, formatMoney } from './api'

type AdminSubscription = {
  id: string
  organisationId: string
  plan: string
  status: string
  currentPeriodEnd: string | null
  invitationsUsedThisMonth: number
  organisation: { id: string; name: string | null }
}
type AdminListing = {
  id: string
  organisationId: string
  category: string | null
  priority: number
  endDate: string
  active: boolean
  organisation: { id: string; name: string | null }
}
type AdminCredit = { id: string; organisationId: string; balance: number; organisation: { id: string; name: string | null } }
type AdminFee = {
  id: string
  feePercent: number
  feeAmount: number
  currency: string
  status: string
  organisation: { id: string; name: string | null }
  purchaseOrder: { poNumber: string }
}
type AdminEnterpriseAccount = {
  id: string
  organisationId: string
  accountManager: string
  accountManagerEmail: string
  contractEnd: string
  monthlyRFQLimit: number
  status: string
  organisation: { id: string; name: string | null }
}

type AdminTab = 'subscriptions' | 'featured' | 'credits' | 'fees' | 'enterprise'

const today = () => new Date().toISOString().slice(0, 10)
const monthFromNow = () => {
  const date = new Date()
  date.setMonth(date.getMonth() + 1)
  return date.toISOString().slice(0, 10)
}

export default function MarketplaceCommercialAdmin() {
  const [tab, setTab] = useState<AdminTab>('subscriptions')
  const [subscriptions, setSubscriptions] = useState<AdminSubscription[]>([])
  const [listings, setListings] = useState<AdminListing[]>([])
  const [credits, setCredits] = useState<AdminCredit[]>([])
  const [fees, setFees] = useState<AdminFee[]>([])
  const [accounts, setAccounts] = useState<AdminEnterpriseAccount[]>([])
  const [feePercent, setFeePercent] = useState('0')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [subscriptionOrgId, setSubscriptionOrgId] = useState('')
  const [listingForm, setListingForm] = useState({ organisationId: '', category: '', startDate: today(), endDate: monthFromNow(), priority: '10' })
  const [creditForm, setCreditForm] = useState({ organisationId: '', amount: '', reason: '' })
  const [creditPacks, setCreditPacks] = useState<Array<{ id: string; credits: number; priceKes: number; active: boolean }>>([])
  const [enterpriseForm, setEnterpriseForm] = useState({
    organisationId: '',
    accountManager: '',
    accountManagerEmail: '',
    accountManagerPhone: '',
    contractStart: today(),
    contractEnd: monthFromNow(),
    monthlyRFQLimit: '0',
    dedicatedSupplierPool: '',
  })

  const reload = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [subs, featured, creditResult, feeResult, enterprise, platformConfig, packs] = await Promise.all([
        apiRequest<{ subscriptions: AdminSubscription[] }>('/api/superadmin/marketplace/supplier-subscriptions'),
        apiRequest<{ listings: AdminListing[] }>('/api/superadmin/marketplace/featured-listings'),
        apiRequest<{ balances: AdminCredit[] }>('/api/superadmin/marketplace/credits'),
        apiRequest<{ fees: AdminFee[] }>('/api/superadmin/marketplace/fees'),
        apiRequest<{ accounts: AdminEnterpriseAccount[] }>('/api/superadmin/marketplace/enterprise-accounts'),
        apiRequest<{ config: Array<{ key: string; value: string }> }>('/api/superadmin/platform-config'),
        apiRequest<{ packs: Array<{ id: string; credits: number; priceKes: number; active: boolean }> }>('/api/superadmin/marketplace/credit-packs'),
      ])
      setSubscriptions(subs.subscriptions)
      setListings(featured.listings)
      setCredits(creditResult.balances)
      setFees(feeResult.fees)
      setAccounts(enterprise.accounts)
      setCreditPacks(packs.packs)
      setFeePercent(platformConfig.config.find((item) => item.key === 'transaction_fee_percent')?.value ?? '0')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load marketplace commercial settings.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void reload() }, [reload])

  const request = async (url: string, method: 'POST' | 'PUT' | 'DELETE', body?: object) => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await apiRequest(url, { method, ...(body ? { body: JSON.stringify(body) } : {}) })
      setMessage('Marketplace settings saved.')
      await reload()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save marketplace settings.')
    } finally {
      setBusy(false)
    }
  }

  const createSubscription = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!subscriptionOrgId.trim()) return
    void request(`/api/superadmin/marketplace/supplier-subscriptions/${encodeURIComponent(subscriptionOrgId.trim())}/create`, 'POST', { plan: 'ENTERPRISE' })
  }

  const createListing = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void request('/api/superadmin/marketplace/featured-listings', 'POST', {
      ...listingForm,
      category: listingForm.category || null,
      priority: Number(listingForm.priority),
    })
  }

  const adjustCredits = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void request(`/api/superadmin/marketplace/credits/${encodeURIComponent(creditForm.organisationId.trim())}/adjust`, 'POST', {
      amount: Number(creditForm.amount),
      reason: creditForm.reason,
    })
  }

  const createEnterprise = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const pool = enterpriseForm.dedicatedSupplierPool.split(',').map((id) => id.trim()).filter(Boolean)
    void request('/api/superadmin/marketplace/enterprise-accounts', 'POST', {
      ...enterpriseForm,
      monthlyRFQLimit: Number(enterpriseForm.monthlyRFQLimit),
      dedicatedSupplierPool: pool,
      priorityMatching: true,
    })
  }

  const saveFeePercent = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void request('/api/superadmin/platform-config/transaction_fee_percent', 'PUT', { value: feePercent })
  }

  const updateSubscription = (subscription: AdminSubscription, plan: string) => {
    void request(`/api/superadmin/marketplace/supplier-subscriptions/${encodeURIComponent(subscription.id)}`, 'PUT', { plan, status: subscription.status })
  }

  const updatePack = (pack: (typeof creditPacks)[number], patch: { priceKes?: number; active?: boolean }) => {
    void request(`/api/superadmin/marketplace/credit-packs/${encodeURIComponent(pack.id)}`, 'PUT', patch)
  }

  const revokeListing = (listing: AdminListing) => {
    const revokeReason = window.prompt('Why are you revoking this featured listing?')?.trim()
    if (!revokeReason) return
    void request(`/api/superadmin/marketplace/featured-listings/${encodeURIComponent(listing.id)}`, 'DELETE', { revokeReason })
  }

  const waiveFee = (feeId: string) => {
    const reason = window.prompt('Why should this platform fee be waived?')?.trim()
    if (!reason) return
    void request(`/api/superadmin/marketplace/fees/${encodeURIComponent(feeId)}/waive`, 'POST', { reason })
  }

  const tabs: Array<[AdminTab, string]> = [
    ['subscriptions', 'Supplier plans'],
    ['featured', 'Featured listings'],
    ['credits', 'Lead credits'],
    ['fees', 'Platform fees'],
    ['enterprise', 'Enterprise accounts'],
  ]

  return (
    <section className="marketplace-commercial-admin">
      <div className="list-toolbar">
        <div><h2>Marketplace commercial tools</h2><p>Manage supplier participation, buyer fees, and enterprise contracts.</p></div>
        <button type="button" className="quiet-button" onClick={() => void reload()} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button>
      </div>
      <div className="filter-row marketplace-admin-tabs" role="tablist" aria-label="Marketplace commercial settings">
        {tabs.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={`quiet-button${tab === key ? ' active' : ''}`} onClick={() => setTab(key)}>{label}</button>)}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p className="rfq-success" role="status">{message}</p>}
      {loading ? <div className="workspace-loading">Loading marketplace settings…</div> : (
        <div className="marketplace-admin-body">
          {tab === 'subscriptions' && <>
            <section className="workspace-panel marketplace-admin-section">
              <h3>Supplier subscription tiers</h3>
              <form className="marketplace-admin-inline-form" onSubmit={createSubscription}>
                <label className="field-label">Supplier organisation ID<input className="input-control" value={subscriptionOrgId} onChange={(event) => setSubscriptionOrgId(event.target.value)} required /></label>
                <button className="button button-primary" disabled={busy}>Assign Enterprise</button>
              </form>
              <div className="table-scroll"><table className="data-table">
                <thead><tr><th>Supplier</th><th>Plan</th><th>Status</th><th>Monthly accepts</th><th>Change plan</th></tr></thead>
                <tbody>{subscriptions.map((subscription) => <tr key={subscription.id}>
                  <td><strong>{subscription.organisation.name ?? subscription.organisationId}</strong><small>{subscription.organisationId}</small></td>
                  <td>{subscription.plan}</td><td>{subscription.status}</td><td>{subscription.invitationsUsedThisMonth}</td>
                  <td><select className="input-control" value={subscription.plan} disabled={busy} onChange={(event) => updateSubscription(subscription, event.target.value)}>
                    <option value="FREE">FREE</option><option value="PRO">PRO</option><option value="ENTERPRISE">ENTERPRISE</option>
                  </select></td>
                </tr>)}</tbody>
              </table></div>
            </section>
          </>}
          {tab === 'featured' && <>
            <section className="workspace-panel marketplace-admin-section">
              <h3>Grant a featured listing</h3>
              <form className="marketplace-admin-form" onSubmit={createListing}>
                <label className="field-label">Supplier organisation ID<input className="input-control" value={listingForm.organisationId} onChange={(event) => setListingForm({ ...listingForm, organisationId: event.target.value })} required /></label>
                <label className="field-label">Category (blank means all)<input className="input-control" value={listingForm.category} onChange={(event) => setListingForm({ ...listingForm, category: event.target.value })} /></label>
                <label className="field-label">Starts<input className="input-control" type="date" value={listingForm.startDate} onChange={(event) => setListingForm({ ...listingForm, startDate: event.target.value })} required /></label>
                <label className="field-label">Ends<input className="input-control" type="date" value={listingForm.endDate} onChange={(event) => setListingForm({ ...listingForm, endDate: event.target.value })} required /></label>
                <label className="field-label">Priority (1–100)<input className="input-control" type="number" min="1" max="100" value={listingForm.priority} onChange={(event) => setListingForm({ ...listingForm, priority: event.target.value })} required /></label>
                <button className="button button-primary" disabled={busy}>Grant listing</button>
              </form>
              <div className="table-scroll"><table className="data-table"><thead><tr><th>Supplier</th><th>Category</th><th>Priority</th><th>Ends</th><th>Status</th><th /></tr></thead>
                <tbody>{listings.map((listing) => <tr key={listing.id}><td>{listing.organisation.name ?? listing.organisationId}</td><td>{listing.category ?? 'All categories'}</td><td>{listing.priority}</td><td>{new Date(listing.endDate).toLocaleDateString('en-KE')}</td><td>{listing.active ? 'Active' : 'Revoked'}</td><td>{listing.active && <button className="quiet-button danger-button" type="button" disabled={busy} onClick={() => revokeListing(listing)}>Revoke</button>}</td></tr>)}</tbody>
              </table></div>
            </section>
          </>}
          {tab === 'credits' && <>
            <section className="workspace-panel marketplace-admin-section">
              <h3>Adjust supplier credits</h3>
              <form className="marketplace-admin-inline-form" onSubmit={adjustCredits}>
                <label className="field-label">Organisation ID<input className="input-control" value={creditForm.organisationId} onChange={(event) => setCreditForm({ ...creditForm, organisationId: event.target.value })} required /></label>
                <label className="field-label">Adjustment (+ / −)<input className="input-control" type="number" step="1" value={creditForm.amount} onChange={(event) => setCreditForm({ ...creditForm, amount: event.target.value })} required /></label>
                <label className="field-label">Reason<input className="input-control" value={creditForm.reason} onChange={(event) => setCreditForm({ ...creditForm, reason: event.target.value })} required minLength={5} /></label>
                <button className="button button-primary" disabled={busy}>Apply adjustment</button>
              </form>
              <div className="table-scroll"><table className="data-table"><thead><tr><th>Supplier</th><th>Organisation ID</th><th>Balance</th></tr></thead>
                <tbody>{credits.map((credit) => <tr key={credit.id}><td>{credit.organisation.name ?? 'Unnamed workspace'}</td><td>{credit.organisationId}</td><td><strong>{credit.balance}</strong></td></tr>)}</tbody></table></div>
              <h4>Credit pack pricing</h4>
              <div className="marketplace-credit-packs">{creditPacks.map((pack) => <label className="field-label" key={pack.id}>{pack.credits} credits · KES
                <input className="input-control" type="number" min="1" step="0.01" value={pack.priceKes} onChange={(event) => setCreditPacks((current) => current.map((item) => item.id === pack.id ? { ...item, priceKes: Number(event.target.value) } : item))} onBlur={(event) => updatePack(pack, { priceKes: Number(event.currentTarget.value) })} />
              </label>)}</div>
            </section>
          </>}
          {tab === 'fees' && <>
            <section className="workspace-panel marketplace-admin-section">
              <h3>Buyer transaction fee</h3>
              <p>Enter a fractional rate: 0.0150 means 1.5%. A zero rate disables new fees.</p>
              <form className="marketplace-admin-inline-form" onSubmit={saveFeePercent}>
                <label className="field-label">Fee rate<input className="input-control" type="number" min="0" max="1" step="0.0001" value={feePercent} onChange={(event) => setFeePercent(event.target.value)} required /></label>
                <button className="button button-primary" disabled={busy}>Save fee rate</button>
              </form>
              <div className="table-scroll"><table className="data-table"><thead><tr><th>Buyer</th><th>PO</th><th>Rate</th><th>Fee</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>{fees.map((fee) => <tr key={fee.id}><td>{fee.organisation.name ?? 'Unnamed workspace'}</td><td>{fee.purchaseOrder.poNumber}</td><td>{(fee.feePercent * 100).toLocaleString('en-KE')}%</td><td>{formatMoney(fee.feeAmount, fee.currency)}</td><td>{fee.status}</td><td>{fee.status !== 'PAID' && fee.status !== 'WAIVED' && <button type="button" className="quiet-button" disabled={busy} onClick={() => waiveFee(fee.id)}>Waive</button>}</td></tr>)}</tbody></table></div>
            </section>
          </>}
          {tab === 'enterprise' && <>
            <section className="workspace-panel marketplace-admin-section">
              <h3>Create enterprise procurement account</h3>
              <form className="marketplace-admin-form" onSubmit={createEnterprise}>
                <label className="field-label">Buyer organisation ID<input className="input-control" value={enterpriseForm.organisationId} onChange={(event) => setEnterpriseForm({ ...enterpriseForm, organisationId: event.target.value })} required /></label>
                <label className="field-label">Account manager<input className="input-control" value={enterpriseForm.accountManager} onChange={(event) => setEnterpriseForm({ ...enterpriseForm, accountManager: event.target.value })} required /></label>
                <label className="field-label">Manager email<input className="input-control" type="email" value={enterpriseForm.accountManagerEmail} onChange={(event) => setEnterpriseForm({ ...enterpriseForm, accountManagerEmail: event.target.value })} required /></label>
                <label className="field-label">Manager phone<input className="input-control" type="tel" value={enterpriseForm.accountManagerPhone} onChange={(event) => setEnterpriseForm({ ...enterpriseForm, accountManagerPhone: event.target.value })} /></label>
                <label className="field-label">Contract starts<input className="input-control" type="date" value={enterpriseForm.contractStart} onChange={(event) => setEnterpriseForm({ ...enterpriseForm, contractStart: event.target.value })} required /></label>
                <label className="field-label">Contract ends<input className="input-control" type="date" value={enterpriseForm.contractEnd} onChange={(event) => setEnterpriseForm({ ...enterpriseForm, contractEnd: event.target.value })} required /></label>
                <label className="field-label">Monthly RFQ limit (0 = unlimited)<input className="input-control" type="number" min="0" value={enterpriseForm.monthlyRFQLimit} onChange={(event) => setEnterpriseForm({ ...enterpriseForm, monthlyRFQLimit: event.target.value })} required /></label>
                <label className="field-label">Priority supplier pool (comma-separated organisation IDs)<input className="input-control" value={enterpriseForm.dedicatedSupplierPool} onChange={(event) => setEnterpriseForm({ ...enterpriseForm, dedicatedSupplierPool: event.target.value })} /></label>
                <button className="button button-primary" disabled={busy}>Create enterprise account</button>
              </form>
              <div className="table-scroll"><table className="data-table"><thead><tr><th>Buyer</th><th>Manager</th><th>Contract ends</th><th>RFQ limit</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>{accounts.map((account) => <tr key={account.id}><td>{account.organisation.name ?? account.organisationId}</td><td>{account.accountManager}<small>{account.accountManagerEmail}</small></td><td>{new Date(account.contractEnd).toLocaleDateString('en-KE')}</td><td>{account.monthlyRFQLimit || 'Unlimited'}</td><td>{account.status}</td><td><button type="button" className="quiet-button" disabled={busy} onClick={() => void request(`/api/superadmin/marketplace/enterprise-accounts/${encodeURIComponent(account.id)}/${account.status === 'SUSPENDED' ? 'restore' : 'suspend'}`, 'POST', account.status === 'SUSPENDED' ? undefined : { reason: 'Suspended by superadmin.' })}>{account.status === 'SUSPENDED' ? 'Restore' : 'Suspend'}</button></td></tr>)}</tbody></table></div>
            </section>
          </>}
        </div>
      )}
    </section>
  )
}
