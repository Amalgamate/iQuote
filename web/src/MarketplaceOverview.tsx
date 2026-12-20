import type { MarketplaceProfile } from './MarketplaceSetup'
import type { MarketplaceSectionPage } from './MarketplaceNavigation'

type Props = {
  profile: MarketplaceProfile
  businessName?: string | null
  listedItemCount: number
  onEditProfile: () => void
  onNavigate: (page: MarketplaceSectionPage) => void
}

type Checkpoint = {
  title: string
  description: string
  status: string
  page: MarketplaceSectionPage
  action: string
  complete?: boolean
}

function CheckpointList({ steps, onNavigate }: { steps: Checkpoint[]; onNavigate: Props['onNavigate'] }) {
  return (
    <ol className="marketplace-checkpoint-list">
      {steps.map((step, index) => (
        <li className={`marketplace-checkpoint${step.complete ? ' is-complete' : ''}`} key={step.title}>
          <span className="marketplace-checkpoint-marker" aria-hidden="true">{step.complete ? '✓' : index + 1}</span>
          <div className="marketplace-checkpoint-copy">
            <strong>{step.title}</strong>
            <p>{step.description}</p>
            <small>{step.status}</small>
          </div>
          <button type="button" className="quiet-button" onClick={() => onNavigate(step.page)}>{step.action}</button>
        </li>
      ))}
    </ol>
  )
}

export default function MarketplaceOverview({ profile, businessName, listedItemCount, onEditProfile, onNavigate }: Props) {
  const supplier = profile.role === 'SUPPLIER' || profile.role === 'BOTH'
  const buyer = profile.role === 'BUYER' || profile.role === 'BOTH'
  const verified = profile.verificationStatus === 'VERIFIED'
  const profileName = profile.displayName || businessName || 'Marketplace profile'
  const verificationLabel = profile.verificationStatus.replaceAll('_', ' ')
  const verificationDescription = verified
    ? 'Your supplier profile is approved for marketplace participation.'
    : profile.verificationStatus === 'REJECTED'
      ? profile.rejectionReason || 'Please contact support for next steps.'
      : profile.verificationStatus === 'SUSPENDED'
        ? 'Marketplace access is currently paused. Contact support for details.'
        : 'Your profile is pending verification. We’ll notify you when it has been reviewed.'

  const supplierSteps: Checkpoint[] = [
    {
      title: 'Supplier verification',
      description: verified ? 'Your profile is approved and eligible for public participation.' : 'Complete your profile and follow up on verification to become visible to buyers.',
      status: verificationLabel,
      page: 'marketplace-settings',
      action: 'Review profile',
      complete: verified,
    },
    {
      title: 'Public listings',
      description: verified ? 'Manage the products and services buyers can find on your profile.' : 'Prepare your catalogue; listings stay private until your profile is verified.',
      status: verified ? `${listedItemCount} item${listedItemCount === 1 ? '' : 's'} selected for publishing` : `${listedItemCount} item${listedItemCount === 1 ? '' : 's'} prepared`,
      page: 'marketplace-listings',
      action: 'Manage listings',
      complete: verified && listedItemCount > 0,
    },
    {
      title: 'Respond to opportunities',
      description: 'Review direct invitations and track the RFQs you have applied to.',
      status: 'Invitations and applications are kept separately',
      page: 'marketplace-invitations',
      action: 'View invitations',
    },
    {
      title: 'Track your applications',
      description: 'Follow proposal decisions and continue active conversations with buyers.',
      status: 'Your application history stays in your workspace',
      page: 'marketplace-applications',
      action: 'View applications',
    },
    ...(buyer ? [] : [{
      title: 'Manage purchase orders',
      description: 'Review orders and keep fulfilment activity in one place.',
      status: 'Orders are shared with your buyer workflow',
      page: 'marketplace-purchase-orders' as const,
      action: 'View orders',
    }]),
    {
      title: 'Share your profile',
      description: 'Get the public catalogue link and print-ready QR codes once verified.',
      status: verified ? 'Sharing tools are ready in Settings' : 'Available after supplier verification',
      page: 'marketplace-settings',
      action: 'Open settings',
      complete: verified,
    },
  ]

  const buyerSteps: Checkpoint[] = [
    {
      title: 'Buyer profile',
      description: 'Keep your organisation details ready for suppliers responding to your requests.',
      status: 'Managed by your organisation',
      page: 'marketplace-settings',
      action: 'Review profile',
      complete: true,
    },
    {
      title: 'Create and manage RFQs',
      description: 'Describe what you need, compare proposals, and keep sourcing activity together.',
      status: 'Your RFQ workspace',
      page: 'marketplace-rfqs',
      action: 'Open RFQs',
    },
    {
      title: 'Manage purchase orders',
      description: 'Track accepted proposals and the orders that follow.',
      status: 'Orders stay linked to marketplace activity',
      page: 'marketplace-purchase-orders',
      action: 'View orders',
    },
  ]

  return (
    <>
      <div className="list-toolbar">
        <div>
          <h2>{profileName}</h2>
          <p>{profile.description || 'Your organisation profile for marketplace participation.'}</p>
        </div>
        <button type="button" className="button button-secondary" onClick={onEditProfile}>Edit profile</button>
      </div>
      <section className={`workspace-panel marketplace-profile-summary ${supplier ? 'supplier-profile-summary' : ''}`}>
        <div className="marketplace-profile-status">
          <span className={`status-badge marketplace-status status-${profile.verificationStatus.toLowerCase()}`}>{verificationLabel}</span>
          <strong>{profile.role === 'BOTH' ? 'Buyer and supplier' : profile.role === 'BUYER' ? 'Buyer' : 'Supplier'}</strong>
        </div>
        {supplier && (
          <div className="marketplace-verification-note" role="status">
            <strong>{verified ? 'Supplier profile verified' : profile.verificationStatus === 'REJECTED' ? 'Verification needs attention' : profile.verificationStatus === 'SUSPENDED' ? 'Supplier profile suspended' : 'Verification in progress'}</strong>
            <span>{verificationDescription}</span>
          </div>
        )}
        {profile.serviceCategories.length > 0 && <div><h3>Service categories</h3><div className="marketplace-chip-list">{profile.serviceCategories.map((category) => <span className="marketplace-chip" key={category}>{category}</span>)}</div></div>}
        {profile.coverageAreas.length > 0 && <div><h3>Coverage areas</h3><div className="marketplace-chip-list">{profile.coverageAreas.map((area) => <span className="marketplace-chip" key={area}>{area}</span>)}</div></div>}
        {profile.role === 'BUYER' && <p className="marketplace-buyer-ready">Your buyer profile is active. You can now post RFQs.</p>}
      </section>
      {supplier && (
        <section className="workspace-panel marketplace-route-panel">
          <header><h3>Your supplier route</h3><p>Move from verification to responding to work and sharing your public profile.</p></header>
          <CheckpointList steps={supplierSteps} onNavigate={onNavigate} />
        </section>
      )}
      {buyer && (
        <section className="workspace-panel marketplace-route-panel">
          <header><h3>Your sourcing route</h3><p>Keep requests, supplier responses, and orders connected as you source.</p></header>
          <CheckpointList steps={buyerSteps} onNavigate={onNavigate} />
        </section>
      )}
    </>
  )
}
