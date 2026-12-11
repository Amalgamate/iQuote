import { useEffect, useState } from 'react'
import './App.css'
import { apiRequest, setSessionExpiredHandler, setSubscriptionPaymentRequiredHandler } from './api'
import MarketingSite from './MarketingSite'
import MarketingPages from './MarketingPages'
import QuoteWorkspace from './QuoteWorkspace'
import SuperadminDashboard from './SuperadminDashboard'
import PublicQuote from './PublicQuote'
import PublicJobProgress from './PublicJobProgress'
import BillingGate from './BillingGate'
import MarketplaceHome from './MarketplaceHome'
import MarketplaceSearchResults from './MarketplaceSearchResults'
import SourcingFlow from './SourcingFlow'
import SourcingConversation from './SourcingConversation'
import MarketplaceSuppliers from './MarketplaceSuppliers'
import MarketplaceChina from './MarketplaceChina'
import MarketplaceCategoryPage from './MarketplaceCategoryPage'
import BookshopLanding from './BookshopLanding'
import BooklistEnquiryForm from './BooklistEnquiryForm'
import ScopeRequestForm from './ScopeRequestForm'
import SupplierPublicProfile from './SupplierPublicProfile'
import AcceptInvite from './AcceptInvite'
import PageLoader from './PageLoader'
import ChatbotWidget from './ChatbotWidget'
import usePrefetchOnIntent from './usePrefetchOnIntent'

type User = {
  id: string
  name: string
  email: string
  role: string
  teamRole?: string
}

type ActingOrganisation = { id: string; name: string | null; status: string }

/**
 * Pages that must never show the assistant.
 *
 * `/quote/:token` and `/job-progress/:token` are opened by a *customer* to
 * approve a quote or watch a job; a sales assistant there is noise, and it is
 * the one place where a wrong AI answer touches someone's money.
 * `/accept-invite` is a single-purpose action with no room for a chat bubble.
 *
 * The workspace is excluded for a different reason: `QuoteWorkspace` already
 * renders `WorkspaceAssistant` at the same bottom-right corner, so showing
 * both would stack two launchers on top of each other.
 */
function assistantHidden(pathname: string) {
  return /^\/quote\/[^/]+\/?$/.test(pathname)
    || /^\/job-progress\/[^/]+\/?$/.test(pathname)
    || pathname === '/accept-invite'
}

/**
 * `MarketingSite` owns its own widget (its "Get started" button lives in that
 * component's state), and it is only reachable while signed out — so the three
 * `MarketingSite` returns below stay bare rather than mounting a second one.
 */

function App() {
  // Every public navigation is a full document request, so the wait starts at
  // the click. Warming the target on hover/focus moves most of that wait to
  // the moment the pointer lands on the link, which is what makes the move
  // between pages feel continuous instead of abrupt.
  usePrefetchOnIntent()

  const pathname = window.location.pathname

  // Redirect /market to /marketplace (fires before any render)
  if (pathname === '/market') { window.location.replace('/marketplace'); return null }

  const publicMatch = pathname.match(/^\/quote\/([^/]+)\/?$/)
  const publicJobMatch = pathname.match(/^\/job-progress\/([^/]+)\/?$/)
  const acceptInviteMatch = pathname === '/accept-invite'
  const marketingPagePath = (pathname === '/industries' || pathname === '/industries/') || pathname === '/features' || pathname === '/how-it-works' || /^\/industries\/[^/]+\/?$/.test(pathname)

  // Public routes that render regardless of auth state
  const bookshopRequestMatch = pathname.match(/^\/suppliers\/([^/]+)\/request\/?$/)
  const mpBooklistRequest = pathname === '/marketplace/bookshops/request' || Boolean(bookshopRequestMatch)
  const mpBookshops       = pathname === '/marketplace/bookshops'
  const supplierProfile   = /^\/suppliers\/([^/]+)\/?$/.test(pathname)
  // Per-scope public request form: /request/<scope>, e.g. /request/plumbing.
  const scopeRequestMatch = pathname.match(/^\/request\/([^/]+)\/?$/)

  // Routes that render only when user is NOT authenticated (checked after loading)
  //
  // `/` is the marketing site — the product's own front page, since most first-time
  // visitors are a business looking for quoting software, not a buyer looking for a
  // supplier. `/about` renders the same page so older links keep working.
  // The marketplace is its own front door at `/marketplace`.
  // This reverses MARKETPLACE_HOMEPAGE_PLAN.md §3; §3.3 in that document records why.
  const mpHome = pathname === '/' || pathname === '/about'
  const mpMarketplace = pathname === '/marketplace'
  const mpSource = pathname === '/marketplace/source'
  const mpSearch = pathname === '/marketplace/search'
  const mpSuppliers = pathname === '/marketplace/suppliers'
  const mpChina = pathname === '/marketplace/china'
  // Conversation mode is the default; form mode stays reachable for 30 days via ?mode=form.
  const mpSourceConversation = mpSource && new URLSearchParams(window.location.search).get('mode') !== 'form'
  // Explicit check prevents /marketplace/bookshops being silently swallowed by the category regex
  const mpCategory    = /^\/marketplace\/[^/]+\/?$/.test(pathname) && !mpBookshops && !mpBooklistRequest && !mpSource && !mpSearch && !mpSuppliers && !mpChina
  const isBusinessPage = pathname === '/business'

  const [user, setUser] = useState<User | null>(null)
  const [actingOrganisation, setActingOrganisation] = useState<ActingOrganisation | null>(null)
  const [exitingActAs, setExitingActAs] = useState(false)
  const [loading, setLoading] = useState(true)
  const [adminMfaLogin, setAdminMfaLogin] = useState(false)
  const [billingLocked, setBillingLocked] = useState(false)
  const [billingOpen, setBillingOpen] = useState(false)
  const [billingReason, setBillingReason] = useState<'manage' | 'trial-cap'>('manage')

  // Global session expiry handler — clears user state when the API returns 401
  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null)
    })
    setSubscriptionPaymentRequiredHandler(() => setBillingLocked(true))
    return () => {
      setSessionExpiredHandler(null)
      setSubscriptionPaymentRequiredHandler(null)
    }
  }, [])

  useEffect(() => {
    if (publicMatch || publicJobMatch || acceptInviteMatch || scopeRequestMatch || marketingPagePath) {
      setLoading(false)
      return
    }

    const loadSession = async () => {
      try {
        const response = await apiRequest<{ user?: User; mfaRequired?: boolean; mfaSetupRequired?: boolean; actingOrganisation?: ActingOrganisation | null }>('/api/auth/me')
        if (response.mfaRequired || response.mfaSetupRequired) {
          setAdminMfaLogin(true)
          setUser(null)
        } else {
          const activeUser = response.user ?? null
          setUser(activeUser)
          const acting = response.actingOrganisation ?? null
          setActingOrganisation(acting)
          // A superadmin inside a workspace also needs the real billing state, because payment
          // problems are one of the most common things they are asked to check.
          if (activeUser && (activeUser.role !== 'SUPERADMIN' || acting)) {
            try {
              const billing = await apiRequest<{ locked: boolean }>('/api/billing/status')
              setBillingLocked(billing.locked)
            } catch {
              setBillingLocked(false)
            }
          }
        }
      } catch {
        setUser(null)
      } finally {
        setLoading(false)
      }
    }

    void loadSession()
  }, [])

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' })
    } catch {
      // Ignore logout request issues and clear the UI.
    } finally {
      setUser(null)
      setBillingLocked(false)
    }
  }

  const exitActAs = async () => {
    setExitingActAs(true)
    try {
      await apiRequest('/api/superadmin/act-as', { method: 'DELETE' })
      window.location.replace('/')
    } catch {
      // Leave the banner in place so the superadmin can retry rather than silently staying.
      setExitingActAs(false)
    }
  }

  // One assistant, mounted once. `audience` only changes the greeting and the
  // quick prompts; the endpoint reads the session itself to decide whether
  // workspace facts may be shared.
  const withAssistant = (page: React.ReactNode) => assistantHidden(pathname)
    ? page
    : (
      <>
        {page}
        <ChatbotWidget audience={user ? 'member' : 'visitor'} />
      </>
    )

  // Customer-facing pages: no assistant (see `assistantHidden`).
  if (publicMatch) {
    return <PublicQuote token={decodeURIComponent(publicMatch[1])} />
  }
  if (publicJobMatch) {
    return <PublicJobProgress token={decodeURIComponent(publicJobMatch[1])} />
  }
  if (acceptInviteMatch) return <AcceptInvite />

  // Always-public routes — render before auth check
  if (marketingPagePath) return withAssistant(<MarketingPages pathname={pathname.replace(/\/+$/, '')} />)
  if (scopeRequestMatch) return withAssistant(<ScopeRequestForm requestSlug={decodeURIComponent(scopeRequestMatch[1])} />)
  if (mpBooklistRequest) return withAssistant(<BooklistEnquiryForm businessId={bookshopRequestMatch ? decodeURIComponent(bookshopRequestMatch[1]) : undefined} />)
  if (mpBookshops) return withAssistant(<BookshopLanding />)
  if (supplierProfile) return withAssistant(<SupplierPublicProfile />)
  if (mpSearch) return withAssistant(<MarketplaceSearchResults />)
  if (mpSuppliers) return withAssistant(<MarketplaceSuppliers />)
  if (mpChina) return withAssistant(<MarketplaceChina />)
  if (mpCategory) return withAssistant(<MarketplaceCategoryPage />)

  // The marketing site is the front page. It does not depend on auth state: a
  // signed-in user who navigates to `/` gets the site, not their workspace, and
  // returns to work from the nav's `Marketplace` / `Sign in` entry points.
  if (mpHome) return <MarketingSite initialScreen={adminMfaLogin ? 'login' : undefined} />

  if (loading) {
    return <PageLoader loading immediate label="Opening your workspace" minMs={0} />
  }

  // The marketplace landing page is public for signed-out visitors.
  if (!user) {
    if (mpSourceConversation) return withAssistant(<SourcingConversation signedIn={false} />)
    if (mpSource) return withAssistant(<SourcingFlow signedIn={false} />)
    if (mpMarketplace) return withAssistant(<MarketplaceHome />)
    if (isBusinessPage) return <MarketingSite initialScreen={adminMfaLogin ? 'login' : undefined} />
    return <MarketingSite initialScreen={adminMfaLogin ? 'login' : undefined} />
  }

  if (mpSourceConversation) return withAssistant(<SourcingConversation signedIn />)
  if (mpSource) return withAssistant(<SourcingFlow signedIn />)

  // Everything below is the workspace. The marketing site has already returned
  // above, so the only workspace URLs are `/business`, `/marketplace/source` and
  // whatever the signed-in user was already on.

  if (user.role === 'SUPERADMIN' && !actingOrganisation) {
    return <SuperadminDashboard user={user} onLogout={handleLogout} />
  }

  if (billingLocked || billingOpen) {
    return <BillingGate isOwner={user.teamRole === 'OWNER'} reason={billingLocked ? 'expired' : billingReason} onBack={billingLocked ? undefined : () => setBillingOpen(false)} onUnlocked={() => { setBillingLocked(false); setBillingOpen(false) }} onLogout={handleLogout} />
  }

  // QuoteWorkspace handles business profile loading, settings, and all workspace pages.
  // If businessProfile is missing (edge case after registration), QuoteWorkspace's
  // settings page provides the business setup form.
  // A superadmin in "act as business" mode gets the same workspace plus a banner back to admin.
  return (
    <>
      {actingOrganisation && (
        <div className="act-as-banner" role="status">
          <span className="act-as-banner-tag">Superadmin</span>
          <span>
            You are inside <strong>{actingOrganisation.name ?? 'this business'}</strong> as its owner.
            Changes you make here are real, and every action is written to the platform audit log.
          </span>
          <button
            type="button"
            className="act-as-banner-exit"
            disabled={exitingActAs}
            onClick={() => void exitActAs()}
          >
            {exitingActAs ? 'Returning…' : '← Back to admin'}
          </button>
        </div>
      )}
      <QuoteWorkspace user={user} onLogout={handleLogout} onOpenBilling={(reason) => { setBillingReason(reason); setBillingOpen(true) }} />
    </>
  )
}

export default App
