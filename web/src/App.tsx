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
import MarketplaceRfqs from './MarketplaceRfqs'
import MarketplaceChina from './MarketplaceChina'
import MarketplaceCategoryPage from './MarketplaceCategoryPage'
import BookshopLanding from './BookshopLanding'
import BooklistEnquiryForm from './BooklistEnquiryForm'
import ShopRescan from './ShopRescan'
import ScopeRequestForm from './ScopeRequestForm'
import MyRequests from './MyRequests'
import SupplierPublicProfile from './SupplierPublicProfile'
import AcceptInvite from './AcceptInvite'
import PageLoader from './PageLoader'
import ChatbotWidget from './ChatbotWidget'
import PwaControls from './PwaControls'
import { launchRedirectTarget } from './shopMemory'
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

/**
 * PWA affordances for every page that does not render its own.
 *
 * `QuoteWorkspace` and `SuperadminDashboard` each mount `<PwaControls />` inline
 * in their topbar, because there the install/offline/update state belongs in the
 * chrome rather than floating over the content. Every other route — the marketing
 * site, the marketplace, the customer's `/quote/:token` page — had no instance at
 * all, which meant a visitor on a phone could use the whole public site and never
 * be told the app was installable, or that they had gone offline.
 *
 * `workspaceOwnsPwaControls` is the guard against two instances fighting over the
 * same bottom-of-screen space.
 *
 * The decision must be "does this route render the workspace?", NOT "is the user
 * signed in?". Every public route in App returns *before* the auth check, so a
 * signed-in user visiting `/industries` or `/marketplace/suppliers` is on a public
 * page that renders no topbar of its own — keying off the session would wrongly
 * suppress the floating row for exactly the people most likely to install the app.
 * Hence the route list below rather than `user`/`loading`.
 */
function workspaceOwnsPwaControls(pathname: string) {
  // Routes that render the workspace or the superadmin dashboard. These are the
  // only ones that mount `<PwaControls />` themselves.
  if (pathname === '/business') return true
  // The sourcing flow is public but is reached from the workspace; it renders no
  // topbar, so it needs the floating row even for a signed-in user.
  return false
}

/**
 * The shop-branded booklist form owns its own PWA affordances.
 *
 * The floating row is a fixed-position overlay anchored to the left edge of the
 * viewport. On a browsing page that is fine — there is nothing else down there.
 * On a form it lands squarely on top of the booklist textarea, which is the
 * one field a parent is looking at while they paste their list.
 *
 * So on this route the floating row is suppressed and the install prompt is
 * rendered inside the form's own action bar instead, where it is part of the
 * page rather than floating over it.
 */
function shopFormOwnsPwaControls(pathname: string) {
  return /^\/suppliers\/[^/]+\/request\/?$/.test(pathname)
    || pathname === '/marketplace/bookshops/request'
    || /^\/request\/[^/]+\/?$/.test(pathname)
}

/**
 * The rescan screen stands between two shops, so it is not "at" one.
 *
 * It gets no install prompt of its own: the app is installed *for a shop*, and
 * the shop the parent is about to scan is not yet known. The generic floating
 * row there read as an instruction to install an app that would then point at
 * the wrong shop.
 */
function rescanScreenSuppressesPwa(pathname: string) {
  return pathname === '/marketplace/bookshops/rescan' || pathname === '/marketplace/bookshops/rescan/'
}

/**
 * The rescan screen has no assistant either.
 *
 * It is three instructions and one link, aimed at a parent standing in a shop
 * with a phone in one hand. A sales assistant on that screen is noise they
 * have to read past, and it has nothing to answer — they are not buying
 * anything yet, they are pointing a camera at a poster.
 */
function rescanScreenSuppressesAssistant(pathname: string) {
  return rescanScreenSuppressesPwa(pathname)
}

/**
 * `/my-requests` — the customer's own list of what they sent to shops,
 * unlocked by a WhatsApp one-time code on the phone number they used.
 *
 * It wears the shop-form chrome (header, powered-by, sticky action bar on the
 * phone and code steps), so it gets neither the floating assistant nor the
 * floating PWA row — exactly like the request form. The installed app is the
 * main way this page is reached, and it already *is* installed there, so an
 * install prompt would be an offer to install what the parent is holding.
 */
function myRequestsPath(pathname: string) {
  return pathname === '/my-requests' || pathname === '/my-requests/'
}

function myRequestsOwnsChrome(pathname: string) {
  return myRequestsPath(pathname)
}

function App() {
  // Every public navigation is a full document request, so the wait starts at
  // the click. Warming the target on hover/focus moves most of that wait to
  // the moment the pointer lands on the link, which is what makes the move
  // between pages feel continuous instead of abrupt.
  usePrefetchOnIntent()

  const pathname = window.location.pathname

  // Redirect /market to /marketplace (fires before any render)
  if (pathname === '/market') { window.location.replace('/marketplace'); return null }

  // Installed app + a remembered shop → open that shop's form, not the site.
  //
  // Fires only on a launch path (`/`, `/about`) — the paths a home-screen tap
  // opens. Every deliberate in-app navigation, including "Browse all
  // bookshops", is left alone; redirecting those made the directory look
  // broken and the app look like it had a single page.
  //
  // `replace`, not `assign`: the marketing page should not sit in the back
  // stack, otherwise the phone's back gesture from the form lands on a page
  // the parent never chose to see.
  const shopRedirect = launchRedirectTarget(pathname)
  if (shopRedirect) { window.location.replace(shopRedirect); return null }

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
  const myRequests = myRequestsPath(pathname)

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
  const mpRfqs = pathname === '/marketplace/rfqs'
  const mpChina = pathname === '/marketplace/china'
  // Conversation mode is the default; form mode stays reachable for 30 days via ?mode=form.
  const mpSourceConversation = mpSource && new URLSearchParams(window.location.search).get('mode') !== 'form'
  // Explicit check prevents /marketplace/bookshops being silently swallowed by the category regex
  const mpCategory    = /^\/marketplace\/[^/]+\/?$/.test(pathname) && !mpBookshops && !mpBooklistRequest && !mpSource && !mpSearch && !mpSuppliers && !mpRfqs && !mpChina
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
    if (publicMatch || publicJobMatch || acceptInviteMatch || scopeRequestMatch || marketingPagePath || myRequests) {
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
  //
  // The floating PWA row rides along with it: every route that gets the assistant
  // is a route without its own topbar, which is exactly the set that had no
  // install/offline affordance. Routes that render the workspace or the admin
  // dashboard skip it here because they mount their own instance inline.
  const pwaOwnedByWorkspace = workspaceOwnsPwaControls(pathname)

  const withAssistant = (page: React.ReactNode) => assistantHidden(pathname)
    ? page
    : (
      <>
        {page}
        {!pwaOwnedByWorkspace && !shopFormOwnsPwaControls(pathname) && !myRequestsOwnsChrome(pathname) && !rescanScreenSuppressesPwa(pathname) && <PwaControls variant="floating" />}
        {/* The shop's form mounts its own docked assistant in its action bar,
            so the floating one is left off that route — two launchers would
            be confusing, and the floating one covers the textarea. */}
        {shopFormOwnsPwaControls(pathname) || myRequestsOwnsChrome(pathname) || rescanScreenSuppressesAssistant(pathname)
          ? null
          : <ChatbotWidget audience={user ? 'member' : 'visitor'} />}
      </>
    )

  // Customer-facing pages: no assistant (see `assistantHidden`), but they are the
  // pages most likely to be opened from a WhatsApp link on a phone — so they do get
  // the floating PWA row. A customer who goes offline mid-approval should be told.
  if (publicMatch) {
    return <><PublicQuote token={decodeURIComponent(publicMatch[1])} /><PwaControls variant="floating" /></>
  }
  if (publicJobMatch) {
    return <><PublicJobProgress token={decodeURIComponent(publicJobMatch[1])} /><PwaControls variant="floating" /></>
  }
  if (acceptInviteMatch) return <><AcceptInvite /><PwaControls variant="floating" /></>

  // Always-public routes — render before auth check
  if (marketingPagePath) return withAssistant(<MarketingPages pathname={pathname.replace(/\/+$/, '')} />)
  if (scopeRequestMatch) return withAssistant(<ScopeRequestForm requestSlug={decodeURIComponent(scopeRequestMatch[1])} />)
  // "My requests" is a signed-out customer page: the phone number + WhatsApp
  // code is the only identity. It renders its own shop-bar chrome and action
  // bar, so `withAssistant` drops the floating chat and PWA row for it.
  if (myRequests) return withAssistant(<MyRequests />)
  if (mpBooklistRequest) return withAssistant(<BooklistEnquiryForm businessId={bookshopRequestMatch ? decodeURIComponent(bookshopRequestMatch[1]) : undefined} />)
  if (pathname === '/marketplace/bookshops/rescan' || pathname === '/marketplace/bookshops/rescan/') {
    return withAssistant(<ShopRescan />)
  }
  if (mpBookshops) return withAssistant(<BookshopLanding />)
  if (supplierProfile) return withAssistant(<SupplierPublicProfile />)
  if (mpSearch) return withAssistant(<MarketplaceSearchResults />)
  if (mpSuppliers) return withAssistant(<MarketplaceSuppliers />)
  if (mpRfqs) return withAssistant(<MarketplaceRfqs />)
  if (mpChina) return withAssistant(<MarketplaceChina />)
  if (mpCategory) return withAssistant(<MarketplaceCategoryPage />)

  // The marketing site is the front page. It does not depend on auth state: a
  // signed-in user who navigates to `/` gets the site, not their workspace, and
  // returns to work from the nav's `Marketplace` / `Sign in` entry points.
  //
  // `MarketingSite` renders its own assistant widget (its "Get started" button
  // lives in that component's state), so this return stays bare of the assistant —
  // but the PWA row is a sibling overlay, not an assistant, so it can ride here.
  if (mpHome) return <><MarketingSite initialScreen={adminMfaLogin ? 'login' : undefined} /><PwaControls variant="floating" /></>

  if (loading) {
    return <PageLoader loading immediate label="Opening your workspace" minMs={0} />
  }

  // The marketplace landing page is public for signed-out visitors.
  if (!user) {
    if (mpSourceConversation) return withAssistant(<SourcingConversation signedIn={false} />)
    if (mpSource) return withAssistant(<SourcingFlow signedIn={false} />)
    if (mpMarketplace) return withAssistant(<MarketplaceHome />)
    // `/business` and the signed-out fallback both render the marketing site,
    // which mounts its own assistant — so the PWA row is added explicitly here
    // rather than via `withAssistant`.
    if (isBusinessPage) return <><MarketingSite initialScreen={adminMfaLogin ? 'login' : undefined} /><PwaControls variant="floating" /></>
    return <><MarketingSite initialScreen={adminMfaLogin ? 'login' : undefined} /><PwaControls variant="floating" /></>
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
    // The billing gate replaces the workspace, so it has no topbar of its own and
    // no inline PWA row — the floating one covers it.
    return <><BillingGate isOwner={user.teamRole === 'OWNER'} reason={billingLocked ? 'expired' : billingReason} onBack={billingLocked ? undefined : () => setBillingOpen(false)} onUnlocked={() => { setBillingLocked(false); setBillingOpen(false) }} onLogout={handleLogout} /><PwaControls variant="floating" /></>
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
