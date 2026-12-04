import { useState, type FormEvent } from 'react'
import { apiRequest } from './api'
import { useScopeCatalogue } from './useScopeCatalogue'
import './MarketplaceOptIn.css'

export type MarketplaceRole = 'BUYER' | 'SUPPLIER' | 'BOTH'

export type MarketplaceProfile = {
  id: string
  organisationId: string
  role: MarketplaceRole
  verificationStatus: 'UNVERIFIED' | 'VERIFIED' | 'REJECTED' | 'SUSPENDED'
  displayName: string | null
  description: string | null
  serviceCategories: string[]
  coverageAreas: string[]
  contactEmail: string | null
  contactPhone: string | null
  rfqEmailOptIn: boolean
  rfqWhatsAppOptIn: boolean
  website: string | null
  pilotCohort: boolean
  verifiedAt: string | null
  verifiedBy: string | null
  rejectedAt: string | null
  rejectionReason: string | null
  createdAt: string
  updatedAt: string
}

type Props = {
  profile: MarketplaceProfile | null
  country?: string | null
  onClose: () => void
  onSaved: (profile: MarketplaceProfile) => void
}

type ProfileForm = {
  role: MarketplaceRole
  displayName: string
  description: string
  serviceCategories: string[]
  coverageAreas: string[]
  contactEmail: string
  contactPhone: string
  rfqEmailOptIn: boolean
  rfqWhatsAppOptIn: boolean
  website: string
}

const COVERAGE_AREA_SUGGESTIONS: Record<string, string[]> = {
  Kenya: ['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Eldoret', 'Thika', 'Kiambu', 'Machakos', 'Nyeri', 'Meru', 'Naivasha', 'Kakamega', 'Kisii', 'Garissa', 'Nationwide'],
  Uganda: ['Kampala', 'Entebbe', 'Jinja', 'Mbarara', 'Gulu', 'Mbale', 'Fort Portal', 'Nationwide'],
  Tanzania: ['Dar es Salaam', 'Arusha', 'Mwanza', 'Dodoma', 'Mbeya', 'Morogoro', 'Zanzibar City', 'Nationwide'],
  Rwanda: ['Kigali', 'Musanze', 'Rubavu', 'Huye', 'Rusizi', 'Nationwide'],
  Nigeria: ['Lagos', 'Abuja', 'Kano', 'Ibadan', 'Port Harcourt', 'Benin City', 'Nationwide'],
  Ghana: ['Accra', 'Kumasi', 'Tamale', 'Takoradi', 'Tema', 'Nationwide'],
  'South Africa': ['Johannesburg', 'Cape Town', 'Durban', 'Pretoria', 'Gqeberha', 'Bloemfontein', 'Nationwide'],
  Ethiopia: ['Addis Ababa', 'Dire Dawa', 'Mekelle', 'Bahir Dar', 'Hawassa', 'Nationwide'],
  Zambia: ['Lusaka', 'Kitwe', 'Ndola', 'Livingstone', 'Nationwide'],
  Malawi: ['Lilongwe', 'Blantyre', 'Mzuzu', 'Zomba', 'Nationwide'],
  Zimbabwe: ['Harare', 'Bulawayo', 'Mutare', 'Gweru', 'Nationwide'],
  Egypt: ['Cairo', 'Alexandria', 'Giza', 'Luxor', 'Nationwide'],
  Morocco: ['Casablanca', 'Rabat', 'Marrakesh', 'Tangier', 'Nationwide'],
}
const GENERIC_COVERAGE_AREAS = [...new Set(Object.values(COVERAGE_AREA_SUGGESTIONS).flat())].sort((a, b) => a.localeCompare(b))

const roleOptions: Array<{ role: MarketplaceRole; title: string; description: string }> = [
  { role: 'BUYER', title: 'Buyer', description: 'Post requests and find businesses to deliver your work.' },
  { role: 'SUPPLIER', title: 'Supplier', description: 'Showcase your services and respond to relevant work requests.' },
  { role: 'BOTH', title: 'Both', description: 'Find providers for your business and offer your own services.' },
]

function initialForm(profile: MarketplaceProfile | null): ProfileForm {
  return {
    role: profile?.role ?? 'BUYER',
    displayName: profile?.displayName ?? '',
    description: profile?.description ?? '',
    serviceCategories: profile?.serviceCategories ?? [],
    coverageAreas: profile?.coverageAreas ?? [],
    contactEmail: profile?.contactEmail ?? '',
    contactPhone: profile?.contactPhone ?? '',
    rfqEmailOptIn: profile?.rfqEmailOptIn ?? false,
    rfqWhatsAppOptIn: profile?.rfqWhatsAppOptIn ?? false,
    website: profile?.website ?? '',
  }
}

export default function MarketplaceSetup({ profile, country, onClose, onSaved }: Props) {
  const scopeCatalogue = useScopeCatalogue()
  const [step, setStep] = useState(1)
  const [form, setForm] = useState<ProfileForm>(() => initialForm(profile))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [savedProfile, setSavedProfile] = useState<MarketplaceProfile | null>(null)
  const [coverageQuery, setCoverageQuery] = useState('')
  const supplierRole = form.role === 'SUPPLIER' || form.role === 'BOTH'
  // Grouped by industry pack so a long catalogue stays readable. The API
  // validates against the same list, so these names are the only ones that save.
  const activeCategoryGroups = scopeCatalogue.status === 'ready'
    ? [...scopeCatalogue.data.scopes.filter((scope) => scope.audience === 'supplier')
        .reduce((groups, scope) => {
          const list = groups.get(scope.group) ?? []
          list.push(scope.name)
          groups.set(scope.group, list)
          return groups
        }, new Map<string, string[]>())]
        .map(([group, names]) => ({ group, names }))
    : []
  const activeServiceCategories = activeCategoryGroups.flatMap((group) => group.names)
  const inactiveSavedCategories = form.serviceCategories.filter((category) => !activeServiceCategories.includes(category))
  const coverageSuggestions = country ? COVERAGE_AREA_SUGGESTIONS[country] ?? GENERIC_COVERAGE_AREAS : GENERIC_COVERAGE_AREAS
  const matchingCoverageSuggestions = coverageQuery.trim()
    ? coverageSuggestions.filter((area) => area.toLocaleLowerCase().includes(coverageQuery.trim().toLocaleLowerCase()) && !form.coverageAreas.some((saved) => saved.toLocaleLowerCase() === area.toLocaleLowerCase())).slice(0, 7)
    : []

  const update = <K extends keyof ProfileForm,>(field: K, value: ProfileForm[K]) => {
    setForm((current) => ({ ...current, [field]: value }))
  }

  const toggleServiceCategory = (category: string) => {
    update('serviceCategories', form.serviceCategories.includes(category)
      ? form.serviceCategories.filter((item) => item !== category)
      : [...form.serviceCategories, category])
  }

  const addCoverageArea = (rawArea = coverageQuery) => {
    const area = rawArea.trim().replace(/,+$/, '').trim()
    if (!area || form.coverageAreas.some((saved) => saved.toLocaleLowerCase() === area.toLocaleLowerCase())) {
      setCoverageQuery('')
      return
    }
    update('coverageAreas', [...form.coverageAreas, area])
    setCoverageQuery('')
  }

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    if (supplierRole && scopeCatalogue.status !== 'ready') {
      setError('Service categories are unavailable. Refresh the page and try again.')
      setSaving(false)
      return
    }
    if (supplierRole && form.serviceCategories.length === 0) {
      setError('Choose at least one service category.')
      setSaving(false)
      return
    }
    const body = {
      role: form.role,
      displayName: form.displayName,
      description: form.description,
      serviceCategories: supplierRole ? form.serviceCategories : [],
      coverageAreas: form.coverageAreas,
      contactEmail: form.contactEmail,
      contactPhone: form.contactPhone,
      rfqEmailOptIn: form.rfqEmailOptIn,
      rfqWhatsAppOptIn: form.rfqWhatsAppOptIn,
      website: form.website,
    }

    try {
      const response = await apiRequest<{ profile: MarketplaceProfile }>('/api/marketplace/profile', {
        method: profile ? 'PUT' : 'POST',
        body: JSON.stringify(body),
      })
      setSavedProfile(response.profile)
      onSaved(response.profile)
      setStep(3)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save your marketplace profile.')
    } finally {
      setSaving(false)
    }
  }

  const confirmation = savedProfile ?? profile

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onClose()
    }}>
      <section className="customer-modal marketplace-setup-modal" role="dialog" aria-modal="true" aria-labelledby="marketplace-setup-title">
        <div className="modal-heading">
          <div>
            <p className="marketplace-step-indicator">Step {step} of 3</p>
            <h2 id="marketplace-setup-title">{step === 1 ? 'How will you use the marketplace?' : step === 2 ? 'Create your profile' : 'You’re all set'}</h2>
          </div>
          <button className="quiet-button" type="button" onClick={onClose} aria-label="Close" disabled={saving}>×</button>
        </div>

        {step === 1 && (
          <>
            <p className="field-hint">Choose how your organisation wants to participate. You can update this later.</p>
            <div className="marketplace-role-options">
              {roleOptions.map((option) => (
                <button
                  type="button"
                  key={option.role}
                  className={`marketplace-role-option${form.role === option.role ? ' selected' : ''}`}
                  aria-pressed={form.role === option.role}
                  onClick={() => update('role', option.role)}
                >
                  <strong>{option.title}</strong>
                  <span>{option.description}</span>
                </button>
              ))}
            </div>
            <div className="modal-actions">
              <button type="button" className="button button-secondary" onClick={onClose}>Cancel</button>
              <button type="button" className="button button-primary" onClick={() => setStep(2)}>Continue</button>
            </div>
          </>
        )}

        {step === 2 && (
          <form onSubmit={(event) => void saveProfile(event)}>
            <div className="marketplace-setup-fields">
              <label className="field-label">Display name
                <input className="input-control" maxLength={120} value={form.displayName} onChange={(event) => update('displayName', event.target.value)} placeholder="How customers should see your business" />
              </label>
              <label className="field-label">About your business
                <textarea className="input-control" rows={3} maxLength={2000} value={form.description} onChange={(event) => update('description', event.target.value)} placeholder="Describe what you do and what makes your service a good fit." />
              </label>
              {supplierRole && (
                <>
                  <fieldset className="marketplace-service-categories">
                    <legend>Service categories</legend>
                    <p>Choose every service category your business offers from the active iQuote catalogue.</p>
                    {scopeCatalogue.status === 'loading' && <small className="field-hint">Loading active categories…</small>}
                    {scopeCatalogue.status === 'error' && <small className="form-error" role="alert">Could not load categories. Refresh the page to try again.</small>}
                    {scopeCatalogue.status === 'ready' && activeServiceCategories.length === 0 && <small className="form-error" role="alert">No supplier categories are currently available.</small>}
                    {inactiveSavedCategories.length > 0 && <div className="marketplace-service-category-group"><span>Saved categories no longer in the active catalogue</span>{inactiveSavedCategories.map((category) => <label key={`saved-${category}`}><input type="checkbox" checked onChange={() => toggleServiceCategory(category)} />{category}<small>Inactive</small></label>)}</div>}
                    {activeCategoryGroups.map(({ group, names }) => <div className="marketplace-service-category-group" key={group}><span>{group}</span>{names.map((category) => <label key={category}><input type="checkbox" checked={form.serviceCategories.includes(category)} onChange={() => toggleServiceCategory(category)} />{category}</label>)}</div>)}
                    {scopeCatalogue.status === 'ready' && form.serviceCategories.length === 0 && <small className="field-hint">Choose at least one category to create a supplier profile.</small>}
                  </fieldset>
              <div className="field-label marketplace-coverage-field">
                <label htmlFor="marketplace-coverage-area-input">Coverage areas</label>
                <div className="marketplace-coverage-values">{form.coverageAreas.map((area) => <span className="marketplace-coverage-chip" key={area}>{area}<button type="button" aria-label={`Remove ${area}`} onClick={() => update('coverageAreas', form.coverageAreas.filter((saved) => saved !== area))}>×</button></span>)}</div>
                <div className="marketplace-coverage-autocomplete">
                  <input id="marketplace-coverage-area-input" className="input-control" maxLength={100} value={coverageQuery} onChange={(event) => setCoverageQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ',') { event.preventDefault(); addCoverageArea() } else if (event.key === 'Backspace' && !coverageQuery && form.coverageAreas.length) update('coverageAreas', form.coverageAreas.slice(0, -1)) }} placeholder="Start typing a town or area" autoComplete="off" role="combobox" aria-autocomplete="list" aria-expanded={Boolean(coverageQuery.trim())} aria-controls="marketplace-coverage-suggestions" />
                  {coverageQuery.trim() && <div id="marketplace-coverage-suggestions" className="marketplace-coverage-suggestions" role="listbox">
                    {matchingCoverageSuggestions.map((area) => <button type="button" role="option" aria-selected="false" key={area} onClick={() => addCoverageArea(area)}>{area}</button>)}
                    {!matchingCoverageSuggestions.some((area) => area.toLocaleLowerCase() === coverageQuery.trim().toLocaleLowerCase()) && <button type="button" className="marketplace-coverage-custom" role="option" aria-selected="false" onClick={() => addCoverageArea()}><span>Use custom area</span><strong>{coverageQuery.trim()}</strong></button>}
                  </div>}
                </div>
                <small className="field-hint">Choose a suggestion or press Enter to add a custom area. Add more than one location.</small>
              </div>
                </>
              )}
              <div className="marketplace-setup-contact">
                <label className="field-label">Contact email
                  <input className="input-control" type="email" maxLength={254} value={form.contactEmail} onChange={(event) => { const value = event.target.value; update('contactEmail', value); if (!value.trim()) update('rfqEmailOptIn', false) }} />
                </label>
                <label className="field-label">Contact phone
                  <input className="input-control" type="tel" maxLength={40} value={form.contactPhone} onChange={(event) => { const value = event.target.value; update('contactPhone', value); if (!value.trim()) update('rfqWhatsAppOptIn', false) }} />
                </label>
              </div>
              {supplierRole && <fieldset className="marketplace-rfq-consent">
                <legend>Marketplace RFQ contact preferences</legend>
                <p>Your contact details stay hidden in supplier results. Turn on a channel to receive RFQ email from iQuote or let invited buyers open a WhatsApp message to you.</p>
                <label><input type="checkbox" checked={form.rfqEmailOptIn} disabled={!form.contactEmail.trim()} onChange={(event) => update('rfqEmailOptIn', event.target.checked)} /> Email me marketplace RFQs at my profile email</label>
                <label><input type="checkbox" checked={form.rfqWhatsAppOptIn} disabled={!form.contactPhone.trim()} onChange={(event) => update('rfqWhatsAppOptIn', event.target.checked)} /> Let invited buyers contact me on WhatsApp</label>
                {(!form.contactEmail.trim() || !form.contactPhone.trim()) && <small>Add the matching contact detail above before enabling its channel.</small>}
              </fieldset>}
              <label className="field-label">Website
                <input className="input-control" type="url" maxLength={500} value={form.website} onChange={(event) => update('website', event.target.value)} placeholder="https://example.com" />
              </label>
            </div>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="modal-actions">
              <button type="button" className="button button-secondary" onClick={() => setStep(1)} disabled={saving}>Back</button>
              <button type="submit" className="button button-primary" disabled={saving || (supplierRole && (scopeCatalogue.status !== 'ready' || form.serviceCategories.length === 0))}>{saving ? 'Saving…' : profile ? 'Save profile' : 'Create profile'}</button>
            </div>
          </form>
        )}

        {step === 3 && confirmation && (
          <>
            <div className="marketplace-confirmation" role="status">
              <span className="marketplace-confirmation-mark" aria-hidden="true">✓</span>
              <h3>{confirmation.role === 'BUYER' ? 'You can now post RFQs' : confirmation.verificationStatus === 'VERIFIED' ? 'Your supplier profile is verified' : confirmation.verificationStatus === 'REJECTED' ? 'Your profile needs an update' : 'Your profile is pending verification'}</h3>
              <p>{confirmation.role === 'BUYER'
                ? 'Your buyer profile is active. You can now post requests for quotes.'
                : confirmation.verificationStatus === 'VERIFIED'
                  ? 'Your supplier profile is verified and eligible for the marketplace pilot.'
                  : confirmation.verificationStatus === 'REJECTED'
                    ? confirmation.rejectionReason ?? 'Please review your profile and contact support for next steps.'
                    : 'We’ll notify you when your supplier profile has been reviewed.'}</p>
            </div>
            <div className="modal-actions">
              <button type="button" className="button button-primary" onClick={onClose}>Done</button>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
