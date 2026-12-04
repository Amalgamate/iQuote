import { useState, type FormEvent } from 'react'
import { apiRequest } from './api'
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
  onClose: () => void
  onSaved: (profile: MarketplaceProfile) => void
}

type ProfileForm = {
  role: MarketplaceRole
  displayName: string
  description: string
  serviceCategories: string
  coverageAreas: string
  contactEmail: string
  contactPhone: string
  rfqEmailOptIn: boolean
  rfqWhatsAppOptIn: boolean
  website: string
}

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
    serviceCategories: profile?.serviceCategories?.join(', ') ?? '',
    coverageAreas: profile?.coverageAreas?.join(', ') ?? '',
    contactEmail: profile?.contactEmail ?? '',
    contactPhone: profile?.contactPhone ?? '',
    rfqEmailOptIn: profile?.rfqEmailOptIn ?? false,
    rfqWhatsAppOptIn: profile?.rfqWhatsAppOptIn ?? false,
    website: profile?.website ?? '',
  }
}

function toList(value: string) {
  return [...new Set(value.split(',').map((item) => item.trim()).filter(Boolean))]
}

export default function MarketplaceSetup({ profile, onClose, onSaved }: Props) {
  const [step, setStep] = useState(1)
  const [form, setForm] = useState<ProfileForm>(() => initialForm(profile))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [savedProfile, setSavedProfile] = useState<MarketplaceProfile | null>(null)

  const update = <K extends keyof ProfileForm,>(field: K, value: ProfileForm[K]) => {
    setForm((current) => ({ ...current, [field]: value }))
  }

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    const body = {
      role: form.role,
      displayName: form.displayName,
      description: form.description,
      serviceCategories: toList(form.serviceCategories),
      coverageAreas: toList(form.coverageAreas),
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
              {(form.role === 'SUPPLIER' || form.role === 'BOTH') && (
                <>
                  <label className="field-label">Service categories
                    <input className="input-control" maxLength={1500} value={form.serviceCategories} onChange={(event) => update('serviceCategories', event.target.value)} placeholder="Printing, signage, branding" />
                    <small className="field-hint">Separate categories with commas.</small>
                  </label>
                  <label className="field-label">Coverage areas
                    <input className="input-control" maxLength={1500} value={form.coverageAreas} onChange={(event) => update('coverageAreas', event.target.value)} placeholder="Nairobi, Kiambu" />
                    <small className="field-hint">Separate towns or areas with commas.</small>
                  </label>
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
              {(form.role === 'SUPPLIER' || form.role === 'BOTH') && <fieldset className="marketplace-rfq-consent">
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
              <button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Saving…' : profile ? 'Save profile' : 'Create profile'}</button>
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
