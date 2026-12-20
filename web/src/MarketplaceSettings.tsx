import CatalogueQrPanel from './CatalogueQrPanel'
import BooklistEnquiryQrPanel from './BooklistEnquiryQrPanel'
import type { MarketplaceProfile } from './MarketplaceSetup'
import type { MarketplaceSectionPage } from './MarketplaceNavigation'

type Props = {
  profile: MarketplaceProfile
  onEditProfile: () => void
  onNavigate: (page: MarketplaceSectionPage) => void
}

export default function MarketplaceSettings({ profile, onEditProfile, onNavigate }: Props) {
  const supplier = profile.role === 'SUPPLIER' || profile.role === 'BOTH'
  const verified = profile.verificationStatus === 'VERIFIED'
  const roleLabel = profile.role === 'BOTH' ? 'Buyer and supplier' : profile.role === 'BUYER' ? 'Buyer' : 'Supplier'

  return (
    <div className="marketplace-settings-page">
      <div className="list-toolbar">
        <div><h2>Marketplace settings</h2><p>Manage your organisation profile, supplier verification, and the links you share publicly.</p></div>
        <button type="button" className="button button-secondary" onClick={onEditProfile}>Edit profile</button>
      </div>
      <section className="workspace-panel marketplace-settings-profile">
        <div className="marketplace-settings-profile-heading">
          <div><h3>Profile and verification</h3><p>{profile.displayName || 'Marketplace profile'} · {roleLabel}</p></div>
          <span className={`status-badge marketplace-status status-${profile.verificationStatus.toLowerCase()}`}>{profile.verificationStatus.replaceAll('_', ' ')}</span>
        </div>
        {profile.description && <p className="marketplace-settings-description">{profile.description}</p>}
        {supplier && (
          <div className="marketplace-verification-note" role="status">
            <strong>{verified ? 'Supplier profile verified' : profile.verificationStatus === 'REJECTED' ? 'Verification needs attention' : profile.verificationStatus === 'SUSPENDED' ? 'Supplier profile suspended' : 'Verification in progress'}</strong>
            <span>{verified
              ? 'Your public catalogue and shareable QR codes are available below.'
              : profile.verificationStatus === 'REJECTED'
                ? profile.rejectionReason || 'Contact support for next steps.'
                : profile.verificationStatus === 'SUSPENDED'
                  ? 'Marketplace access is currently paused. Contact support for details.'
                  : 'Public listings and shareable QR codes become available after supplier verification.'}</span>
          </div>
        )}
        {profile.serviceCategories.length > 0 && <div><h4>Service categories</h4><div className="marketplace-chip-list">{profile.serviceCategories.map((category) => <span className="marketplace-chip" key={category}>{category}</span>)}</div></div>}
        {profile.coverageAreas.length > 0 && <div><h4>Coverage areas</h4><div className="marketplace-chip-list">{profile.coverageAreas.map((area) => <span className="marketplace-chip" key={area}>{area}</span>)}</div></div>}
      </section>
      {supplier && (
        <>
          <section className="workspace-panel marketplace-settings-plan">
            <div><h3>Supplier plan and lead credits</h3><p>Manage your supplier plan, invitation allowance, and lead credits alongside RFQ invitations.</p></div>
            <button type="button" className="button button-secondary" onClick={() => onNavigate('marketplace-invitations')}>Manage supplier access</button>
          </section>
          <section className="marketplace-settings-sharing" aria-labelledby="marketplace-sharing-title">
            <header><h3 id="marketplace-sharing-title">Public links and QR codes</h3><p>Share these links with customers. They lead to your public catalogue and booklist request form.</p></header>
            <CatalogueQrPanel verified={verified} />
            <BooklistEnquiryQrPanel verified={verified} />
          </section>
        </>
      )}
      {!supplier && (
        <section className="workspace-panel marketplace-settings-buyer-note">
          <h3>Public supplier links</h3>
          <p>Catalogue QR codes are available to verified supplier profiles. Your buyer profile and RFQ access remain available from this workspace.</p>
        </section>
      )}
    </div>
  )
}
