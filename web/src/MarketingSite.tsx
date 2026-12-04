import { useEffect, useRef, useState, type FormEvent } from 'react'
import { apiRequest } from './api'
import './MarketingSite.css'
import ChatbotWidget from './ChatbotWidget'
import { FeaturedIndustryLinks } from './MarketingPages'
import heroMockup from './assets/hero-mockup.jpg'
import featConsidered from './assets/feat-considered.jpg'
import featLink from './assets/feat-link.jpg'
import featTracking from './assets/feat-tracking.jpg'
import personaStudio from './assets/persona-studio.jpg'
import personaTrades from './assets/persona-trades.jpg'

declare global {
  interface Window {
    google?: { accounts: { id: {
      initialize(options: { client_id: string; callback: (response: { credential: string }) => void }): void
      renderButton(parent: HTMLElement, options: Record<string, unknown>): void
    } } }
  }
}

// Real face photos via Unsplash CDN (royalty-free)
const FACES = {
  amina:     'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=120&h=120&fit=crop&crop=face&auto=format',
  david:     'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&h=120&fit=crop&crop=face&auto=format',
  siti:      'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=120&h=120&fit=crop&crop=face&auto=format',
  badgeAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=80&h=80&fit=crop&crop=face&auto=format',
  editorialDesk: 'https://images.unsplash.com/photo-1664575262619-b28fef7a40a4?w=1200&h=700&fit=crop&auto=format',
  personaConsultant: 'https://images.unsplash.com/photo-1560250097-0b93528c311a?w=120&h=120&fit=crop&crop=face&auto=format',
}

const africanMarkets = [
  { country: 'Kenya', currency: 'KES', name: 'Kenyan shilling' },
  { country: 'Uganda', currency: 'UGX', name: 'Ugandan shilling' },
  { country: 'Tanzania', currency: 'TZS', name: 'Tanzanian shilling' },
  { country: 'Rwanda', currency: 'RWF', name: 'Rwandan franc' },
  { country: 'Nigeria', currency: 'NGN', name: 'Nigerian naira' },
  { country: 'Ghana', currency: 'GHS', name: 'Ghanaian cedi' },
  { country: 'South Africa', currency: 'ZAR', name: 'South African rand' },
  { country: 'Egypt', currency: 'EGP', name: 'Egyptian pound' },
  { country: 'Morocco', currency: 'MAD', name: 'Moroccan dirham' },
  { country: 'Ethiopia', currency: 'ETB', name: 'Ethiopian birr' },
  { country: 'Algeria', currency: 'DZD', name: 'Algerian dinar' },
  { country: 'Angola', currency: 'AOA', name: 'Angolan kwanza' },
  { country: 'Botswana', currency: 'BWP', name: 'Botswana pula' },
  { country: 'Zambia', currency: 'ZMW', name: 'Zambian kwacha' },
  { country: 'Malawi', currency: 'MWK', name: 'Malawian kwacha' },
  { country: 'Mozambique', currency: 'MZN', name: 'Mozambican metical' },
  { country: 'Namibia', currency: 'NAD', name: 'Namibian dollar' },
  { country: 'Mauritius', currency: 'MUR', name: 'Mauritian rupee' },
  { country: 'Madagascar', currency: 'MGA', name: 'Malagasy ariary' },
  { country: 'Senegal', currency: 'XOF', name: 'West African CFA franc' },
  { country: 'Côte d’Ivoire', currency: 'XOF', name: 'West African CFA franc' },
  { country: 'Cameroon', currency: 'XAF', name: 'Central African CFA franc' },
  { country: 'DR Congo', currency: 'CDF', name: 'Congolese franc' },
  { country: 'Tunisia', currency: 'TND', name: 'Tunisian dinar' },
  { country: 'Zimbabwe', currency: 'ZWG', name: 'Zimbabwe Gold' },
  { country: 'Eswatini', currency: 'SZL', name: 'Swazi lilangeni' },
]

const featuredAfricanMarkets = [
  africanMarkets[0], // Kenya
  africanMarkets[1], // Uganda
  africanMarkets[2], // Tanzania
  africanMarkets[3], // Rwanda
  africanMarkets[6], // South Africa
]

const countryFlagCodes: Record<string, string> = {
  Kenya: 'ke', Uganda: 'ug', Tanzania: 'tz', Rwanda: 'rw', 'South Africa': 'za',
}

const earlyAccessPoints = [
  { title: 'Opens on any phone', text: 'Customers review and approve from one secure link. No attachments, no app, no account.' },
  { title: 'Made for M-Pesa-first businesses', text: 'Quote in Kenyan shillings, record payments, and set up M-Pesa collection from your customers.' },
  { title: 'Built with early customers', text: 'We are working with our first pilot businesses. Start a free trial and tell us what you need.' },
]

type Step = 1 | 2 | 3 | 4 | 5 | 6
type Plan = 'STARTER' | 'GROWTH' | 'TEAM'
type IndustryTypeOption = { slug: string; name: string }
// The signup list is the live set of active packs. "Other business" is the one generic
// option that is always offered, so signup still works if the list cannot load.
const otherBusinessType: IndustryTypeOption = { slug: 'general', name: 'Other business' }

const planCards: Array<{ id: Plan; name: string; detail: string }> = [
  { id: 'STARTER', name: 'Starter', detail: 'For independent businesses' },
  { id: 'GROWTH', name: 'Growth', detail: 'For a growing business' },
  { id: 'TEAM', name: 'Team', detail: 'For a team quoting together' },
]

// Shown until /api/public/plans responds (or if it cannot be reached). Keep in step with
// api/src/plans.ts and the admin price screen; the live API values win when available.
const fallbackPlanInfo: Record<Plan, { amount: number | null; quotes: number; users: number }> = {
  STARTER: { amount: 800, quotes: 30, users: 1 },
  GROWTH: { amount: 1500, quotes: 500, users: 2 },
  TEAM: { amount: 4500, quotes: 2000, users: 5 },
}

function formatPlanPrice(amount: number | null) {
  return amount === null ? '' : `KSh ${amount.toLocaleString('en-KE')}`
}

function planFeatures(id: Plan, quotes: number, users: number): string[] {
  const volume = `Up to ${quotes.toLocaleString('en-KE')} new quotes a month`
  const people = users === 1 ? '1 user' : `Up to ${users} users`
  if (id === 'STARTER') return [volume, 'Branded quotes shared by one link', 'Customer approval and tracking', 'Invoices and payment records', people]
  if (id === 'GROWTH') return ['Everything in Starter', volume, 'Jobs and milestones', 'Collect customer payments by M-Pesa', 'iQuote Market (post RFQs, receive proposals)', 'Business reports', people]
  return ['Everything in Growth', volume, 'Team roles: owner, admin, member', 'Send quotes from your own email domain', 'iQuote Market + Procurement panel', people]
}

function navigateAfterAuthentication() {
  const next = new URLSearchParams(window.location.search).get('next')
  if (next === '/marketplace/source') window.location.assign(next)
  else window.location.reload()
}

export default function MarketingSite({ initialScreen }: { initialScreen?: 'login' | 'signup' } = {}) {
  const initialScreenFromUrl = new URLSearchParams(window.location.search).get('screen')
  const [screen, setScreen] = useState<'landing' | 'signup' | 'login' | 'market' | 'forgot-password' | 'reset-password'>(
    (initialScreenFromUrl === 'reset-password' ? 'reset-password' : initialScreenFromUrl === 'login' ? 'login' : initialScreenFromUrl === 'signup' ? 'signup' : (initialScreen ?? (window.location.pathname === '/market' ? 'market' : 'landing'))) as 'landing' | 'signup' | 'login' | 'market' | 'forgot-password' | 'reset-password'
  )
  const [step, setStep] = useState<Step>(1)
  const [resendWait, setResendWait] = useState(0)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [localCode, setLocalCode] = useState('')
  const [businessName, setBusinessName] = useState('')
  const [businessType, setBusinessType] = useState('')
  const [industryTypes, setIndustryTypes] = useState<IndustryTypeOption[]>([otherBusinessType])
  const [country, setCountry] = useState('Kenya')
  const [phone, setPhone] = useState('')
  const [whatsappPhone, setWhatsappPhone] = useState('')
  const [whatsappCode, setWhatsappCode] = useState('')
  const [plan, setPlan] = useState<Plan>('GROWTH')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [recoveryEmail, setRecoveryEmail] = useState('')
  const [recoveryPassword, setRecoveryPassword] = useState('')
  const [recoveryConfirmPassword, setRecoveryConfirmPassword] = useState('')
  const [googleClientId, setGoogleClientId] = useState('')
  const googleButtonRef = useRef<HTMLDivElement>(null)
  const googleSignupButtonRef = useRef<HTMLDivElement>(null)
  const [googleSignupCredential, setGoogleSignupCredential] = useState('')
  const [loginMfaRequired, setLoginMfaRequired] = useState(false)
  const [loginMfaSetupRequired, setLoginMfaSetupRequired] = useState(false)
  const [loginMfaSecret, setLoginMfaSecret] = useState('')
  const [loginMfaCode, setLoginMfaCode] = useState('')
  const [stageView, setStageView] = useState<'paper' | 'mockup'>('paper')
  const [quoteApproved, setQuoteApproved] = useState(false)
  const [planInfo, setPlanInfo] = useState<Partial<Record<Plan, { amount: number | null; quotes: number; users: number }>>>({})
  const [trialLimits, setTrialLimits] = useState({ quotes: 7, invoices: 7 })

  useEffect(() => {
    let cancelled = false
    apiRequest<{ types: IndustryTypeOption[] }>('/api/public/industry-types')
      .then((response) => {
        if (!cancelled && response.types.length) {
          setIndustryTypes([...response.types.filter((type) => type.slug !== otherBusinessType.slug), otherBusinessType])
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    let cancelled = false
    apiRequest<{ trialLimits?: { quotes: number; invoices: number }; plans: Array<{ plan: Plan; amount: number | null; entitlements: { quotesPerMonth: number; teamMembers: number } }> }>('/api/public/plans')
      .then((response) => {
        if (cancelled) return
        if (response.trialLimits) setTrialLimits(response.trialLimits)
        const next: Partial<Record<Plan, { amount: number | null; quotes: number; users: number }>> = {}
        for (const item of response.plans) next[item.plan] = { amount: item.amount, quotes: item.entitlements.quotesPerMonth, users: item.entitlements.teamMembers }
        setPlanInfo(next)
      })
      .catch(() => {}) // keep the fallback figures if the API cannot be reached
    return () => { cancelled = true }
  }, [])

  const planDisplay = (id: Plan) => planInfo[id] ?? fallbackPlanInfo[id]

  useEffect(() => {
    if (resendWait <= 0) return
    const timer = window.setTimeout(() => setResendWait((current) => Math.max(0, current - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [resendWait])

  useEffect(() => {
    const selector = '.site-page .site-hero, .site-page .site-intro, .site-page .site-testimonials, .site-page .site-features, .site-page .site-market, .site-page .site-steps, .site-page .site-plans, .site-page .site-final-cta, .site-page .site-footer, .site-page .market-page-hero, .site-page .market-opportunity-board'
    const reset = () => document.querySelectorAll<HTMLElement>(selector).forEach((section) => {
      section.style.removeProperty('--pointer-x')
      section.style.removeProperty('--pointer-y')
    })
    const trackPointer = (event: PointerEvent) => {
      const section = (event.target as Element | null)?.closest<HTMLElement>(selector)
      if (!section) return
      const bounds = section.getBoundingClientRect()
      section.style.setProperty('--pointer-x', String((event.clientX - bounds.left) / bounds.width - 0.5))
      section.style.setProperty('--pointer-y', String((event.clientY - bounds.top) / bounds.height - 0.5))
    }
    document.addEventListener('pointermove', trackPointer, { passive: true })
    document.addEventListener('pointerleave', reset)
    return () => {
      document.removeEventListener('pointermove', trackPointer)
      document.removeEventListener('pointerleave', reset)
      reset()
    }
  }, [])

  const startSignup = () => {
    setError('')
    setNotice('')
    setScreen('signup')
    setStep(1)
    setCode('')
    setLocalCode('')
    setResendWait(0)
    setName('')
    setEmail('')
    setPassword('')
    setGoogleSignupCredential('')
    setBusinessName('')
    setBusinessType('')
    setCountry('Kenya')
    setPhone('')
    setWhatsappPhone('')
    setWhatsappCode('')
    setPlan('GROWTH')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const requestCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (step === 2 && resendWait > 0) {
      setError(`You can request another code in ${resendWait} seconds.`)
      return
    }
    setBusy(true)
    setError('')
    try {
      const response = await apiRequest<{ delivery: string; devCode?: string }>('/api/auth/verification/send', {
        method: 'POST', body: JSON.stringify({ email }),
      })
      setLocalCode(response.devCode ?? '')
      setResendWait(30)
      setStep(2)
      setNotice(response.delivery === 'sent' ? 'A verification code is on its way to your inbox.' : 'Local simulation: use the code shown below to continue.')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not send a verification code.')
    } finally { setBusy(false) }
  }

  const verifyCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await apiRequest('/api/auth/verification/verify', { method: 'POST', body: JSON.stringify({ email, code }) })
      setStep(3)
      setNotice('Email verified. Now tell us a little about your business.')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not verify that code.')
    } finally { setBusy(false) }
  }

  const requestPhoneCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (resendWait > 0) { setError(`You can request another WhatsApp code in ${resendWait} seconds.`); return }
    setBusy(true)
    setError('')
    try {
      await apiRequest('/api/auth/phone-verification/send', { method: 'POST', body: JSON.stringify({ email, phone: whatsappPhone }) })
      setWhatsappCode('')
      setResendWait(60)
      setStep(4)
      setNotice('A six-digit verification code has been sent to your WhatsApp number.')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not send a WhatsApp verification code.')
    } finally { setBusy(false) }
  }

  const verifyPhoneCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await apiRequest('/api/auth/phone-verification/verify', { method: 'POST', body: JSON.stringify({ email, phone: whatsappPhone, code: whatsappCode }) })
      setStep(5)
      setNotice('WhatsApp number verified. Choose a plan to finish your setup.')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not verify that WhatsApp code.')
    } finally { setBusy(false) }
  }

  const completeSignup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const signupDetails = { name, email, password, businessName, businessType, country, phone, whatsappPhone, plan }
      const response = googleSignupCredential
        ? await apiRequest<{ welcomeEmailSent: boolean }>('/api/auth/google/signup', {
            method: 'POST', body: JSON.stringify({ credential: googleSignupCredential, businessName, businessType, country, phone, whatsappPhone, plan }),
          })
        : await apiRequest<{ welcomeEmailSent: boolean }>('/api/auth/register', {
            method: 'POST', body: JSON.stringify(signupDetails),
          })
      setGoogleSignupCredential('')
      setStep(6)
      setNotice(response.welcomeEmailSent ? 'Your welcome and getting started email has been sent.' : 'Your workspace was created in local simulation mode. Email delivery is ready to activate with Resend.')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not create your workspace.')
    } finally { setBusy(false) }
  }

  const login = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await apiRequest<{ mfaRequired?: boolean; mfaSetupRequired?: boolean }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: loginEmail, password: loginPassword }) })
      if (result.mfaRequired) { setLoginMfaRequired(true); setBusy(false) }
      else if (result.mfaSetupRequired) {
        const setup = await apiRequest<{ secret: string; otpauth: string }>('/api/superadmin/mfa/setup')
        setLoginMfaSecret(setup.secret)
        setLoginMfaSetupRequired(true)
        setBusy(false)
      } else navigateAfterAuthentication()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to sign in.')
      setBusy(false)
    }
  }

  const requestPasswordReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await apiRequest<{ message: string }>('/api/auth/password/forgot', { method: 'POST', body: JSON.stringify({ email: recoveryEmail }) })
      setNotice(result.message)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to request a reset link.')
    } finally { setBusy(false) }
  }

  const resetPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    if (recoveryPassword !== recoveryConfirmPassword) { setError('The passwords do not match.'); return }
    setBusy(true)
    try {
      const token = new URLSearchParams(window.location.search).get('token') ?? ''
      const result = await apiRequest<{ message: string }>('/api/auth/password/reset', { method: 'POST', body: JSON.stringify({ token, password: recoveryPassword }) })
      setNotice(result.message)
      setLoginPassword('')
      window.history.replaceState({}, '', `${window.location.pathname}?screen=login`)
      setScreen('login')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to reset your password.')
    } finally { setBusy(false) }
  }

  const completeGoogleSignup = async (credential: string) => {
    setBusy(true)
    setError('')
    try {
      const identity = await apiRequest<{ name: string; email: string }>('/api/auth/google/signup/start', {
        method: 'POST', body: JSON.stringify({ credential }),
      })
      setGoogleSignupCredential(credential)
      setName(identity.name)
      setEmail(identity.email)
      setPassword('')
      setNotice('Google verified your email. Add your business details to finish setting up your workspace.')
      setStep(3)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to continue with Google.')
    } finally { setBusy(false) }
  }

  const completeGoogleLogin = async (credential: string) => {
    setBusy(true)
    setError('')
    try {
      const result = await apiRequest<{ mfaRequired?: boolean; mfaSetupRequired?: boolean }>('/api/auth/google', {
        method: 'POST', body: JSON.stringify({ credential }),
      })
      if (result.mfaRequired) { setLoginMfaRequired(true); setBusy(false) }
      else if (result.mfaSetupRequired) {
        const setup = await apiRequest<{ secret: string; otpauth: string }>('/api/superadmin/mfa/setup')
        setLoginMfaSecret(setup.secret)
        setLoginMfaSetupRequired(true)
        setBusy(false)
      } else navigateAfterAuthentication()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to sign in with Google.')
      setBusy(false)
    }
  }

  useEffect(() => {
    apiRequest<{ enabled: boolean; clientId: string }>('/api/auth/google/config')
      .then((config) => { if (config.enabled) setGoogleClientId(config.clientId) })
      .catch(() => {})
  }, [])

  useEffect(() => {
    const signupMode = screen === 'signup' && step === 1
    const loginMode = screen === 'login' && !loginMfaRequired && !loginMfaSetupRequired
    const buttonRef = signupMode ? googleSignupButtonRef : googleButtonRef
    if (!googleClientId || (!signupMode && !loginMode) || !buttonRef.current) return
    const renderButton = () => {
      if (!window.google || !buttonRef.current) return
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: (response) => {
          if (!response.credential) return
          if (signupMode) void completeGoogleSignup(response.credential)
          else void completeGoogleLogin(response.credential)
        },
      })
      buttonRef.current.replaceChildren()
      window.google.accounts.id.renderButton(buttonRef.current, {
        type: 'standard', theme: 'outline', size: 'large',
        text: signupMode ? 'signup_with' : 'continue_with', shape: 'rectangular',
        width: Math.min(360, buttonRef.current.clientWidth), logo_alignment: 'left',
      })
    }
    const existing = document.querySelector<HTMLScriptElement>('script[data-google-identity]')
    if (window.google) renderButton()
    else if (existing) existing.addEventListener('load', renderButton, { once: true })
    else {
      const script = document.createElement('script')
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.defer = true
      script.dataset.googleIdentity = 'true'
      script.addEventListener('load', renderButton, { once: true })
      document.head.appendChild(script)
    }
    return () => { buttonRef.current?.replaceChildren() }
  }, [googleClientId, screen, step, loginMfaRequired, loginMfaSetupRequired])

  const verifyLoginMfa = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (loginMfaSetupRequired) await apiRequest('/api/superadmin/mfa/verify', { method: 'POST', body: JSON.stringify({ code: loginMfaCode }) })
      else await apiRequest('/api/auth/superadmin-mfa/verify', { method: 'POST', body: JSON.stringify({ code: loginMfaCode }) })
      navigateAfterAuthentication()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to verify code.')
      setBusy(false)
    }
  }

  if (screen === 'market') {
    if (new URLSearchParams(window.location.search).has('legacy')) return <MarketLanding />
    window.location.replace('/marketplace')
    return null
  }

  if (screen === 'landing') {
    return <div className="site-page marketing-home">
      <header className="site-header">
        <a href="#top" className="site-brand" aria-label="iQuote home"><span className="site-brand-mark">iQ</span><span className="site-brand-word">i<span className="site-brand-q">Q</span>uote<span className="site-brand-dot">.</span></span></a>
        <nav className="site-nav"><a href="/industries">Industries</a><a href="/features">Features</a><a href="/how-it-works">How it works</a><a href="/marketplace">iQuote Market</a><a href="#plans">Plans</a></nav>
        <div className="site-header-actions"><button className="site-login" onClick={() => { setScreen('login'); setError('') }}>Sign in</button><button className="site-cta site-cta-small" onClick={startSignup}>Start your trial <span>↗</span></button></div>
      </header>
      <main id="top">
        <section className="site-hero">
          <div className="hero-copy">
            <p className="site-kicker"><span className="kicker-rule" /> QUOTING, WITH ROOM TO GROW</p>
            <h1>Good work deserves a <em>clear</em> quote.</h1>
            <p className="hero-lede">Create clear quotes for products, services, and project work — from plumbing and construction to consulting, retail, technology, and more.</p>
            <div className="hero-actions"><button className="site-cta" onClick={startSignup}>Create your workspace <span>↗</span></button><a className="hero-secondary" href="#how">See how it works <span>↓</span></a></div>
            <div className="hero-reassurance"><span className="reassurance-icon">✓</span><span>14-day free trial · no card needed · pay monthly by M-Pesa after</span></div>
          </div>
          <div className="quote-stage" aria-label="Quote document preview">
            <div className="stage-controls">
              <button 
                type="button" 
                className={stageView === 'paper' ? 'stage-toggle active' : 'stage-toggle'} 
                onClick={() => setStageView('paper')}
              >
                📄 Interactive Quote
              </button>
              <button 
                type="button" 
                className={stageView === 'mockup' ? 'stage-toggle active' : 'stage-toggle'} 
                onClick={() => setStageView('mockup')}
              >
                ✨ 3D Device View
              </button>
            </div>

            {/* Floating WhatsApp-Style Badges */}
            <div className="floating-badge badge-top">
              <img src={FACES.badgeAvatar} alt="Amina" className="badge-face-avatar" />
              <div className="badge-content">
                <b>{quoteApproved ? 'Accepted & Signed!' : 'Quote Approved!'}</b>
                <small>Amina W. · Horizon House · 2m ago</small>
              </div>
              <span className="badge-tick">✓</span>
            </div>

            <div className="floating-badge badge-bottom">
              <span className="badge-avatar">💳</span>
              <div className="badge-content">
                <b>KSh 181,440</b>
                <small>Ready to invoice</small>
              </div>
              <span className="badge-tag">Paid</span>
            </div>

            <div className="floating-badge badge-side">
              <span className="radar-ping-dot"><span className="radar-ping-ring" /></span>
              <span>Client viewing now</span>
            </div>

            {stageView === 'mockup' ? (
              <div className="hero-mockup-frame">
                <img src={heroMockup} alt="iQuote 3D preview on tablet" className="hero-mockup-img" />
              </div>
            ) : (
              <article className="marketing-quote-paper">
                <div className="paper-top"><span className="paper-logo">NORTH<span> / </span>STUDIO</span><span className="paper-label">QUOTATION<br /><b>QT-2026-0048</b></span></div>
                <div className="paper-rule" />
                <div className="paper-meta"><div><small>PREPARED FOR</small><b>Horizon House</b><span>Westlands, Nairobi</span></div><div><small>VALID UNTIL</small><b>18 Dec 2026</b><span>Prepared 18 Nov 2026</span></div></div>
                <div className="paper-title"><small>PROJECT</small><h2>Brand identity<br />& launch kit</h2></div>
                <div className="paper-table"><div className="paper-table-head"><span>DESCRIPTION</span><span>AMOUNT</span></div><div><span>Brand strategy & direction</span><b>KSh 48,000</b></div><div><span>Visual identity system</span><b>KSh 72,000</b></div><div><span>Launch assets & guidelines</span><b>KSh 36,000</b></div></div>
                <div className="paper-total"><span>Total <small>incl. VAT</small></span><b>KSh 181,440</b></div>
                <div className="paper-sign">
                  <span>{quoteApproved ? '✓ Approved by customer on 18 Nov 2026' : 'One link to review, approve, and get started.'}</span>
                  <button 
                    type="button" 
                    className={quoteApproved ? 'approved-button' : ''}
                    onClick={() => setQuoteApproved(!quoteApproved)}
                  >
                    {quoteApproved ? 'Approved ✓' : 'Review quote ↗'}
                  </button>
                </div>
              </article>
            )}

            <div className="stage-note"><span>01</span><span>From first draft<br />to clear next step.</span></div>
          </div>
          <div className="hero-bottom">
            <span>MADE FOR INDEPENDENT TEAMS</span>
            <div className="hero-personas">
              <div className="persona-chip">
                <img src={personaStudio} alt="Creative Studios" className="persona-chip-img" />
                <span>Studios</span>
              </div>
              <i />
              <div className="persona-chip">
                <img src={personaTrades} alt="Trades & Contractors" className="persona-chip-img" />
                <span>Trades &amp; Contracting</span>
              </div>
              <i />
              <div className="persona-chip">
                <img src={FACES.personaConsultant} alt="Consultants" className="persona-chip-img" />
                <span>Consultants</span>
              </div>
              <i />
              <div className="persona-chip" style={{ padding: '4px 10px' }}>
                <span>Education &amp; Supply</span>
              </div>
              <i />
              <div className="persona-chip" style={{ padding: '4px 10px' }}>
                <span>Retail &amp; Supply</span>
              </div>
            </div>
          </div>
        </section>
        <section className="site-intro" id="how">
          <div className="intro-copy">
            <p className="site-kicker">THE WHOLE CONVERSATION, IN ONE PLACE</p>
            <h2>From “how much?”<br />to <em>“let’s do it.”</em></h2>
            <p>A quote should make the decision easier for your customer and the follow-through easier for you. iQuote gives your work a polished home, then keeps the next step visible.</p>
            <div className="intro-stats">
              <div className="intro-stat"><span className="stat-number">26+</span><span className="stat-label">African markets supported</span></div>
              <div className="intro-stat-divider" />
              <div className="intro-stat"><span className="stat-number">1</span><span className="stat-label">link, no attachments</span></div>
              <div className="intro-stat-divider" />
              <div className="intro-stat"><span className="stat-number">14d</span><span className="stat-label">free to explore</span></div>
            </div>
          </div>
          <div className="intro-visual">
            <div className="intro-photo-frame">
              <img src={FACES.editorialDesk} alt="Business owner reviewing a quote at her desk" className="intro-photo" />
              <div className="intro-photo-badge">
                <span className="radar-ping-dot"><span className="radar-ping-ring" /></span>
                <div><b>Quote sent</b><small>Awaiting customer review</small></div>
              </div>
            </div>
          </div>
        </section>
        <section className="site-industries-preview" id="industries">
          <div><p className="site-kicker">QUOTE FOR THE WORK YOU DO</p><h2>One workspace.<br /><em>Many kinds of business.</em></h2><p>Use flexible line items and customer links for trade jobs, professional services, product orders, supply lists, and more.</p><a href="/industries">Explore industries and examples ↗</a></div>
          <FeaturedIndustryLinks />
        </section>
        <section className="site-testimonials">
          <div className="testimonials-header">
            <p className="site-kicker"><span className="kicker-rule" /> BUILT WITH EARLY BUSINESSES</p>
            <h2>Help shape iQuote.</h2>
          </div>
          <div className="testimonials-grid">
            {earlyAccessPoints.map((point) => (
              <article className="testimonial-card" key={point.title}>
                <blockquote className="testimonial-quote"><b>{point.title}.</b> {point.text}</blockquote>
              </article>
            ))}
          </div>
        </section>
        <section className="site-features" id="features">
          <div className="feature-heading">
            <p className="site-kicker">LESS CHASING. MORE MOMENTUM.</p>
            <h2>Small details. A more confident sale.</h2>
          </div>
          <div className="feature-grid">
            <article className="feature-card">
              <div className="feature-image-container">
                <img src={featConsidered} alt="Quotes that feel considered" className="feature-img" />
                <span className="feature-card-tag">Polished</span>
              </div>
              <span className="feature-number">01</span>
              <h3>Quotes that feel considered</h3>
              <p>Present scope, line items, tax, terms, and your brand in a clean document customers can understand.</p>
              <a href="#plans">Explore the workspace <span>↗</span></a>
            </article>
            <article className="feature-card">
              <div className="feature-image-container">
                <img src={featLink} alt="One clear link to share" className="feature-img" />
                <span className="feature-card-tag">1-Click</span>
              </div>
              <span className="feature-number">02</span>
              <h3>One clear link to share</h3>
              <p>Send a secure customer view. They can review the detail and respond without an account or attachment hunt.</p>
              <a href="#plans">See the customer view <span>↗</span></a>
            </article>
            <article className="feature-card">
              <div className="feature-image-container">
                <img src={featTracking} alt="Know what happens next" className="feature-img" />
                <span className="feature-card-tag">Real-Time</span>
              </div>
              <span className="feature-number">03</span>
              <h3>Know what happens next</h3>
              <p>See when a quote is opened, approved, or declined, then keep your customer list and follow-up in reach.</p>
              <a href="#plans">See quote tracking <span>↗</span></a>
            </article>
          </div>
        </section>
        <section className="site-africa" id="africa">
          <div className="africa-copy">
            <p className="site-kicker"><span className="kicker-rule" /> BUILT FOR BUSINESS ACROSS AFRICA</p>
            <h2>Quote in your<br /><em>local currency.</em></h2>
            <p>Local currency support across 26 African markets, with more being added. Here are a few of the countries we support.</p>
            <div className="africa-payments">
              <span className="africa-payments-icon" aria-hidden="true">↗</span>
              <div><strong>M-Pesa customer collection is live for Kenyan businesses on the Growth plan.</strong><p>Collect invoice payments via M-Pesa STK Push. Send customers a payment prompt directly from their invoice. More mobile money networks coming across Africa.</p><div className="africa-provider-list"><span>M-Pesa</span><span>MTN MoMo</span><span>More networks</span></div></div>
            </div>
            <small className="africa-availability-note">M-Pesa collection available in Kenya. More networks coming.</small>
          </div>
          <div className="africa-market-panel">
            <div className="africa-market-panel-heading"><span>SUPPORTED MARKETS</span><strong>26+ <small>across Africa</small></strong></div>
            <div className="africa-currency-grid">{featuredAfricanMarkets.map((market) => <div className="africa-currency-chip" key={market.country} title={`${market.country} · ${market.name}`}><img className="africa-country-flag" src={`https://flagcdn.com/w80/${countryFlagCodes[market.country]}.png`} srcSet={`https://flagcdn.com/w160/${countryFlagCodes[market.country]}.png 2x`} alt={`${market.country} flag`} loading="lazy" /><span className="africa-country-name">{market.country}</span><strong>{market.currency}</strong></div>)}</div>
            <p>Including more countries and currencies across the continent.</p>
          </div>
        </section>
        <section className="site-market" id="market">
          <div className="market-heading">
            <div>
              <p className="site-kicker"><span className="kicker-rule" /> A NEW WAY TO FIND WORK</p>
              <h2>Good work should<br /><em>find its way to you.</em></h2>
            </div>
            <p className="market-intro-copy">iQuote Market is live. Buyers post structured requests with line items, budget and deadline. Verified suppliers receive private invitations and submit proposals. The winning bid moves straight into your workspace as a quote.</p>
          </div>
          <div className="market-demo-layout">
            <article className="market-request-window" aria-label="Illustrative marketplace request">
              <div className="market-window-bar"><div className="market-window-dots"><i /><i /><i /></div><span>iQuote Market <b>LIVE</b></span><span className="market-window-lock">Private invitations</span></div>
              <div className="market-request-body">
                <div className="market-request-label"><span>NEW OPPORTUNITY</span><span className="market-sample-tag">SAMPLE REQUEST</span></div>
                <div className="market-request-title-row"><div><span className="market-category-pill">Branding &amp; print</span><h3>Branded launch kit</h3><p>A Nairobi wellness brand is preparing for a new studio opening.</p></div><div className="market-request-amount"><small>ESTIMATED BUDGET</small><b>KSh 120k–180k</b></div></div>
                <div className="market-request-details"><div><small>WHAT THEY NEED</small><b>1,000 branded T-shirts<br />3 roll-up banners</b></div><div><small>DELIVERY AREA</small><b>Westlands, Nairobi</b></div><div><small>RESPONSE BY</small><b>28 November</b></div></div>
                <div className="market-matched-row"><div className="market-avatar-stack"><span>ST</span><span>MK</span><span>+6</span></div><div><b>Invited businesses</b><small>Matched by service and delivery area</small></div><span className="market-invite-count">8 invited</span></div>
                <div className="market-request-footer"><span>Example request · sign up to post or respond</span><button type="button" onClick={() => startSignup()}>Join the marketplace <span>↗</span></button></div>
              </div>
            </article>
            <aside className="market-side-note">
              <div className="market-direction-chip"><span>↗</span> LIVE MARKETPLACE</div>
              <h3>New work can flow into the tools you already use.</h3>
              <p>A selected proposal could become a regular quote in your iQuote workspace, keeping the customer, pricing, and next steps connected.</p>
              <div className="market-flow-list">
                <div><span>01</span><div><b>Customer shares a request</b><small>Clear scope, location, timing, and budget.</small></div></div>
                <div><span>02</span><div><b>Relevant businesses are invited</b><small>Private invitations keep each proposal confidential.</small></div></div>
                <div><span>03</span><div><b>Chosen proposal moves forward</b><small>Continue the conversation in the provider workspace.</small></div></div>
              </div>
              <p className="market-status-note"><span /> iQuote Market is live. Sign up to post a request as a buyer or list your services as a verified supplier.</p><a className="market-explore-link" href="/marketplace">Open iQuote Market <span>↗</span></a>
            </aside>
          </div>
        </section>
        <section className="site-steps"><div className="steps-intro"><p className="site-kicker">A SHORTER WAY TO GET STARTED</p><h2>Your workspace,<br /><em>your way of working.</em></h2><p>Set up the essentials first. You can refine your profile, quote defaults, and team access as your business grows.</p><button className="site-cta" onClick={startSignup}>Start with your email <span>↗</span></button></div><div className="step-list"><div><span>01</span><section><h3>Verify your email</h3><p>Keep your account yours from the beginning. We send one short code and you can request a fresh one if needed.</p></section></div><div><span>02</span><section><h3>Add your business</h3><p>Choose a name, country, and contact number. We set a sensible starting currency for your region.</p></section></div><div><span>03</span><section><h3>Explore a trial plan</h3><p>Pick the plan you expect to use. You get 14 days free with no card, then pay monthly by M-Pesa.</p></section></div></div></section>
        <section className="site-plans" id="plans"><div><p className="site-kicker">A PLAN FOR YOUR NEXT CHAPTER</p><h2>Start simple.<br /><em>Grow when ready.</em></h2><p className="plan-note">Every new workspace starts with a 14-day free trial that includes Growth features, no card needed. The trial covers up to {trialLimits.quotes} quotes and {trialLimits.invoices} invoices. After the trial, pick a plan and pay monthly by M-Pesa.</p></div><div className="plan-tiles">{planCards.map((item, index) => <article key={item.id} className={index === 1 ? 'plan-tile plan-featured' : 'plan-tile'}><div className="plan-tile-top"><span>{item.name}</span>{index === 1 && <small>GOOD PLACE TO START</small>}</div><p>{item.detail}</p>{planDisplay(item.id).amount !== null && <p className="plan-price" style={{ margin: '6px 0 14px', fontSize: '1.05rem' }}><b>{formatPlanPrice(planDisplay(item.id).amount)}</b> / month</p>}<ul>{planFeatures(item.id, planDisplay(item.id).quotes, planDisplay(item.id).users).map(feature => <li key={feature}><span>✓</span>{feature}</li>)}</ul><button className={index === 1 ? 'site-cta' : 'site-plan-link'} onClick={startSignup}>Explore this plan <span>↗</span></button></article>)}</div></section>
        <section className="site-final-cta"><div><p className="site-kicker">A CALMER QUOTING DESK STARTS HERE</p><h2>Make your next quote<br />your best one yet.</h2></div><button className="site-cta site-cta-light" onClick={startSignup}>Set up iQuote <span>↗</span></button></section>
      </main>
      <footer className="site-footer"><a href="#top" className="site-brand"><span className="site-brand-mark">iQ</span><span className="site-brand-word">i<span className="site-brand-q">Q</span>uote<span className="site-brand-dot">.</span></span></a><span>Thoughtful quoting for growing businesses.</span><span>© iQuote</span></footer>
      <ChatbotWidget onStartTrial={startSignup} />
    </div>
  }

  if (screen === 'login' && (loginMfaRequired || loginMfaSetupRequired)) return <div className="onboarding-page onboarding-page-no-header"><div className="onboarding-layout login-layout mfa-enrollment-layout"><section className="onboarding-form-side"><div className="onboarding-form-wrap"><div className="login-brand-row"><span className="site-brand"><span className="site-brand-mark">iQ</span><span className="site-brand-word">i<span className="site-brand-q">Q</span>uote<span className="site-brand-dot">.</span></span></span></div><p className="site-kicker">SUPERADMIN SECURITY</p><h1>{loginMfaSetupRequired ? 'Set up Google Authenticator.' : 'Enter your authenticator code.'}</h1><p className="onboarding-copy">{loginMfaSetupRequired ? 'Add iQuote to Google Authenticator with this key, then enter the six-digit code it shows. You’ll only set this up once.' : 'Enter the current six-digit code from Google Authenticator.'}</p>{loginMfaSetupRequired && <div className="mfa-setup-card"><span>SETUP KEY · iQuote ({loginEmail})</span><code>{loginMfaSecret}</code><small>In Google Authenticator, tap +, choose Enter a setup key, and use time-based.</small></div>}<form onSubmit={verifyLoginMfa} className="onboarding-form"><label>6-digit code<input className="code-input" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required value={loginMfaCode} onChange={event => setLoginMfaCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" /></label>{error && <p className="onboarding-error">{error}</p>}<button className="site-cta onboarding-submit" disabled={busy}>{busy ? 'Verifying…' : loginMfaSetupRequired ? 'Finish setup' : 'Verify and continue'} <span>↗</span></button><button type="button" className="back-link" onClick={async () => { await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {}); setLoginMfaRequired(false); setLoginMfaSetupRequired(false); setLoginMfaCode(''); setLoginMfaSecret('') }}>← Back to sign in</button></form></div></section><OnboardingAside /></div></div>
  if (screen === 'forgot-password' || screen === 'reset-password') return <div className="onboarding-page onboarding-page-no-header"><div className="onboarding-layout login-layout"><section className="onboarding-form-side"><div className="onboarding-form-wrap"><div className="login-brand-row"><button className="site-brand" onClick={() => setScreen('landing')}><span className="site-brand-mark">iQ</span><span className="site-brand-word">i<span className="site-brand-q">Q</span>uote<span className="site-brand-dot">.</span></span></button></div>{screen === 'forgot-password' ? <><p className="site-kicker">ACCOUNT RECOVERY</p><h1>Reset your password.</h1><p className="onboarding-copy">Enter the email on your workspace. If it matches an account, we’ll send a secure reset link.</p>{notice && <p className="onboarding-notice">{notice}</p>}<form onSubmit={requestPasswordReset} className="onboarding-form"><label>Email address<input type="email" required autoComplete="email" value={recoveryEmail} onChange={event => setRecoveryEmail(event.target.value)} placeholder="you@yourbusiness.com" /></label>{error && <p className="onboarding-error">{error}</p>}<button className="site-cta onboarding-submit" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'} <span>↗</span></button></form></> : <><p className="site-kicker">ACCOUNT RECOVERY</p><h1>Choose a new password.</h1><p className="onboarding-copy">Use at least 8 characters. This reset link can only be used once and expires after 30 minutes.</p><form onSubmit={resetPassword} className="onboarding-form"><label>New password<input type="password" required minLength={8} autoComplete="new-password" value={recoveryPassword} onChange={event => setRecoveryPassword(event.target.value)} placeholder="At least 8 characters" /></label><label>Confirm password<input type="password" required minLength={8} autoComplete="new-password" value={recoveryConfirmPassword} onChange={event => setRecoveryConfirmPassword(event.target.value)} placeholder="Enter it again" /></label>{error && <p className="onboarding-error">{error}</p>}<button className="site-cta onboarding-submit" disabled={busy}>{busy ? 'Saving…' : 'Set new password'} <span>↗</span></button></form></>}<button type="button" className="back-link" onClick={() => { setScreen('login'); setError(''); setNotice('') }}>← Back to sign in</button></div></section><OnboardingAside /></div></div>
  if (screen === 'login') return <div className="onboarding-page onboarding-page-no-header"><div className="onboarding-layout login-layout"><section className="onboarding-form-side"><div className="onboarding-form-wrap"><div className="login-brand-row"><button className="site-brand" onClick={() => setScreen('landing')}><span className="site-brand-mark">iQ</span><span className="site-brand-word">i<span className="site-brand-q">Q</span>uote<span className="site-brand-dot">.</span></span></button></div><p className="site-kicker">YOUR WORKSPACE IS WAITING</p><h1>Welcome back.</h1><p className="onboarding-copy">Sign in to pick up where your business left off.</p>{notice && <p className="onboarding-notice">{notice}</p>}<form onSubmit={login} className="onboarding-form"><label>Email address<input type="email" required autoComplete="email" value={loginEmail} onChange={event => setLoginEmail(event.target.value)} placeholder="you@yourbusiness.com" /></label><label>Password<input type="password" required autoComplete="current-password" value={loginPassword} onChange={event => setLoginPassword(event.target.value)} placeholder="Your password" /></label><div className="recovery-link-row"><button type="button" className="inline-action" onClick={() => { setRecoveryEmail(loginEmail); setScreen('forgot-password'); setError(''); setNotice('') }}>Forgot password?</button></div>{error && <p className="onboarding-error">{error}</p>}<button className="site-cta onboarding-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} <span>↗</span></button></form>{googleClientId && <div className="google-login-area"><div className="google-login-divider"><span>or sign in with</span></div><div className="google-login-button" ref={googleButtonRef} /></div>}<p className="login-footer-link">New to iQuote? <button className="inline-action" onClick={startSignup}>Create an account</button></p></div></section><OnboardingAside /></div></div>

  const labels = ['Account', 'Verify email', 'Business', 'Verify WhatsApp', 'Plan']
  const back = () => {
    setError('')
    setNotice('')
    if (step === 3 && googleSignupCredential) {
      setGoogleSignupCredential('')
      setStep(1)
      return
    }
    setStep((current) => Math.max(1, current - 1) as Step)
  }
  return <div className="onboarding-page onboarding-page-no-header"><div className="onboarding-layout login-layout signup-layout"><section className="onboarding-form-side">
    {step < 6 ? <div className="onboarding-form-wrap"><div className="login-brand-row"><button className="site-brand" onClick={() => setScreen('landing')}><span className="site-brand-mark">iQ</span><span className="site-brand-word">i<span className="site-brand-q">Q</span>uote<span className="site-brand-dot">.</span></span></button></div><div className="step-progress" aria-label={`Step ${Math.min(step, 5)} of 5`}>{labels.map((label, index) => <div key={label} className={step === index + 1 ? 'progress-item current' : step > index + 1 ? 'progress-item complete' : 'progress-item'}><span>{step > index + 1 ? '✓' : `0${index + 1}`}</span><small>{label}</small></div>)}</div>
      {step === 1 && <><p className="site-kicker">STEP 01 · YOUR ACCOUNT</p><h1>Let’s get your<br />workspace started.</h1><p className="onboarding-copy">Create your sign-in and verify your email, or continue with Google to skip email verification.</p><form onSubmit={requestCode} className="onboarding-form"><label>Full name<input required autoComplete="name" value={name} onChange={event => setName(event.target.value)} placeholder="e.g. Asha Njeri" /></label><label>Work email<input required type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@yourbusiness.com" /></label><label>Password<input required type="password" autoComplete="new-password" minLength={8} value={password} onChange={event => setPassword(event.target.value)} placeholder="At least 8 characters" /></label>{error && <p className="onboarding-error">{error}</p>}<button className="site-cta onboarding-submit" disabled={busy}>{busy ? 'Sending code…' : 'Continue with email'} <span>↗</span></button><small className="terms-note">By continuing, you agree to iQuote’s <a href="/terms" target="_blank" rel="noopener noreferrer">terms of service</a> and <a href="/privacy" target="_blank" rel="noopener noreferrer">privacy policy</a>.</small></form>{googleClientId && <div className="google-login-area"><div className="google-login-divider"><span>or sign up with</span></div><div className="google-login-button" ref={googleSignupButtonRef} /></div>}</>}
      {step === 2 && <><p className="site-kicker">STEP 02 · EMAIL VERIFICATION</p><h1>Check your<br />inbox.</h1><p className="onboarding-copy">We sent a six-digit code to <b>{email}</b>. Enter it below to keep going.</p>{notice && <p className="onboarding-notice">{notice}</p>}{localCode && <div className="simulation-code"><span>LOCAL PREVIEW CODE</span><b>{localCode}</b></div>}<form onSubmit={verifyCode} className="onboarding-form"><label>Six-digit code<input className="code-input" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" /></label>{error && <p className="onboarding-error">{error}</p>}<button className="site-cta onboarding-submit" disabled={busy}>{busy ? 'Verifying…' : 'Verify and continue'} <span>↗</span></button><button type="button" className="resend-code" disabled={busy} onClick={() => { setError(''); void requestCode(new Event('submit') as unknown as FormEvent<HTMLFormElement>) }}>Resend code</button></form><button className="back-link" onClick={back}>← Change email address</button></>}
      {step === 3 && <><p className="site-kicker">STEP 03 · YOUR BUSINESS</p><h1>Tell us about<br />your business.</h1><p className="onboarding-copy">Choose what you do. We’ll start your workspace with relevant service categories and quote templates. You can change everything later.</p><form onSubmit={event => void requestPhoneCode(event)} className="onboarding-form"><label>Business name<input required autoComplete="organization" value={businessName} onChange={event => setBusinessName(event.target.value)} placeholder="e.g. North Studio" /></label><label>Business type<select required value={businessType} onChange={event => setBusinessType(event.target.value)}><option value="" disabled>Choose a business type</option>{industryTypes.map((option) => <option key={option.slug} value={option.name}>{option.name}</option>)}</select></label><div className="onboarding-two"><label>Country<select value={country} onChange={event => setCountry(event.target.value)}>{africanMarkets.map((market) => <option key={market.country}>{market.country}</option>)}<option>United Kingdom</option><option>United States</option><option>Other</option></select></label><label>Business phone <span className="optional-label">optional</span><input type="tel" autoComplete="tel" value={phone} onChange={event => setPhone(event.target.value)} placeholder="+254 700 000 000" /></label></div><label>Account WhatsApp number<input type="tel" required autoComplete="tel" inputMode="tel" value={whatsappPhone} onChange={event => setWhatsappPhone(event.target.value)} placeholder="+254 700 000 000" /><small className="terms-note">Include the country code. We’ll send a one-time code to verify it.</small></label>{notice && <p className="onboarding-notice">{notice}</p>}{error && <p className="onboarding-error">{error}</p>}<button className="site-cta onboarding-submit" disabled={busy}>{busy ? 'Sending WhatsApp code…' : 'Verify WhatsApp number'} <span>↗</span></button></form><button className="back-link" onClick={back}>← Back</button></>}
      {step === 4 && <><p className="site-kicker">STEP 04 · VERIFY WHATSAPP</p><h1>Check your<br />WhatsApp.</h1><p className="onboarding-copy">We sent a six-digit code to <b>{whatsappPhone}</b>. Enter it below to verify the account number.</p>{notice && <p className="onboarding-notice">{notice}</p>}<form onSubmit={verifyPhoneCode} className="onboarding-form"><label>Six-digit code<input className="code-input" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" value={whatsappCode} onChange={event => setWhatsappCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" /></label>{error && <p className="onboarding-error">{error}</p>}<button className="site-cta onboarding-submit" disabled={busy}>{busy ? 'Verifying…' : 'Verify and continue'} <span>↗</span></button><button type="button" className="resend-code" disabled={busy || resendWait > 0} onClick={() => { setError(''); void requestPhoneCode(new Event('submit') as unknown as FormEvent<HTMLFormElement>) }}>{resendWait > 0 ? `Resend in ${resendWait}s` : 'Resend WhatsApp code'}</button></form><button className="back-link" onClick={back}>← Change WhatsApp number</button></>}
      {step === 5 && <><p className="site-kicker">STEP 05 · CHOOSE A PLAN</p><h1>Choose your<br />workspace plan.</h1><p className="onboarding-copy">Your business and WhatsApp number are ready. Choose a plan to continue.</p><button className="back-link" onClick={back}>← Back</button></>}
    <p className="login-footer-link">Already have an account? <button className="inline-action" onClick={() => { setScreen('login'); setError('') }}>Sign in</button></p></div> : <div className="onboarding-form-wrap completion-wrap"><div className="login-brand-row"><button className="site-brand" onClick={() => setScreen('landing')}><span className="site-brand-mark">iQ</span><span className="site-brand-word">i<span className="site-brand-q">Q</span>uote<span className="site-brand-dot">.</span></span></button></div><div className="completion-check">✓</div><p className="site-kicker">YOUR TRIAL WORKSPACE IS READY</p><h1>Welcome to<br />{businessName}.</h1><p className="onboarding-copy">Your 14-day free trial is active, with Growth features included. You chose <b>{planCards.find(item => item.id === plan)?.name}</b> for after the trial. No payment details were collected.</p>{notice && <p className="onboarding-notice">{notice}</p>}<div className="completion-summary"><span>Business</span><b>{businessName}</b><span>Plan</span><b>{planCards.find(item => item.id === plan)?.name} · 14-day trial</b><span>Account</span><b>{email}</b></div><button className="site-cta onboarding-submit" onClick={navigateAfterAuthentication}>Open your workspace <span>↗</span></button></div>}
  </section><OnboardingAside />{step === 5 && <div className="plan-picker" role="dialog" aria-label="Choose a trial plan"><div className="plan-picker-inner"><p className="site-kicker">STEP 05 · CHOOSE A TRIAL PLAN</p><h2>Choose your workspace shape.</h2><p className="plan-picker-copy">No card needed. Your 14-day trial includes Growth features and up to {trialLimits.quotes} quotes and {trialLimits.invoices} invoices. After that, you pay monthly by M-Pesa for the plan you choose.</p><div className="signup-plan-list">{planCards.map(item => <button type="button" key={item.id} onClick={() => setPlan(item.id)} className={plan === item.id ? 'signup-plan selected' : 'signup-plan'}><span className="radio-dot">{plan === item.id && <i />}</span><span className="signup-plan-text"><b>{item.name}</b><small>{item.detail}{planDisplay(item.id).amount !== null ? ` · ${formatPlanPrice(planDisplay(item.id).amount)} / month after the trial` : ''}</small><em>{planFeatures(item.id, planDisplay(item.id).quotes, planDisplay(item.id).users).join(' · ')}</em></span><span className="trial-pill">14-day trial</span></button>)}</div>{error && <p className="onboarding-error">{error}</p>}<div className="plan-picker-actions"><button className="back-link" onClick={back}>← Back</button><button className="site-cta" disabled={busy} onClick={event => { event.preventDefault(); void completeSignup(new Event('submit') as unknown as FormEvent<HTMLFormElement>) }}>{busy ? 'Creating workspace…' : 'Create trial workspace'} <span>↗</span></button></div></div></div>}</div></div>
}

function MarketLanding() {
  const [selectedOpportunityType, setSelectedOpportunityType] = useState<'ALL' | 'RFQ' | 'RFS' | 'RFP'>('ALL')
  const opportunityTypes = ['ALL', 'RFQ', 'RFS', 'RFP'] as const
  const opportunities = [
    { id: 'RFQ-2048', type: 'RFQ' as const, category: 'Print & promotional', title: 'Branded tote bags and aprons', scope: '500 tote bags · 120 aprons', place: 'Nairobi · Westlands', budget: 'KSh 95k–140k', closes: 'Closes in 4 days', art: 'print' },
    { id: 'RFS-1172', type: 'RFS' as const, category: 'Security & installation', title: 'CCTV setup across two offices', scope: 'Site visit · installation · handover', place: 'Mombasa · Nyali', budget: 'KSh 180k–260k', closes: 'Closes in 6 days', art: 'install' },
    { id: 'RFP-0831', type: 'RFP' as const, category: 'Creative services', title: 'Brand refresh and launch campaign', scope: 'Identity · launch assets · guidelines', place: 'Nairobi · Hybrid', budget: 'KSh 300k–500k', closes: 'Closes in 8 days', art: 'creative' },
  ]
  const visibleOpportunities = selectedOpportunityType === 'ALL' ? opportunities : opportunities.filter(item => item.type === selectedOpportunityType)

  return <div className="site-page market-page">
    <header className="site-header">
      <a href="/" className="site-brand" aria-label="iQuote home"><span className="site-brand-mark">iQ</span><span className="site-brand-word">i<span className="site-brand-q">Q</span>uote<span className="site-brand-dot">.</span></span></a>
      <nav className="site-nav" aria-label="Market navigation"><a href="/">Home</a><a href="#how-market">How it works</a><a href="#vendor-steps">Become a vendor</a></nav>
      <div className="site-header-actions"><a className="site-cta site-cta-small" href="#vendor-steps">Vendor guide <span>↓</span></a></div>
    </header>
    <main id="market-top">
      <section className="market-page-hero">
        <div className="market-page-copy">
          <p className="site-kicker"><span className="kicker-rule" /> IQUOTE MARKET · LIVE NOW</p>
          <h1>Find work that fits <em>what you do.</em></h1>
          <p>iQuote Market connects buyers who need work done with verified suppliers who can deliver. Post a request with your requirements, receive private proposals, and award the best bid — all in one workspace.</p>
          <div className="market-page-actions"><a className="site-cta" href="#how-market">See how it works <span>↓</span></a><a className="market-text-link" href="#vendor-steps">How to become a vendor <span>↗</span></a></div>
          <div className="market-page-note"><span /> Create a free iQuote account to access Market as a buyer or supplier.</div>
        </div>
        <div className="market-page-card">
          <div className="market-window-bar"><div className="market-window-dots"><i /><i /><i /></div><span>Opportunity preview</span><span className="market-sample-tag">SAMPLE</span></div>
          <div className="market-request-body">
            <span className="market-category-pill">Branding &amp; print</span>
            <h2>Branded launch kit</h2>
            <p className="market-page-card-copy">A sample customer request for a new wellness studio in Nairobi.</p>
            <div className="market-request-details"><div><small>SCOPE</small><b>1,000 T-shirts<br />3 roll-up banners</b></div><div><small>AREA</small><b>Westlands</b></div><div><small>BUDGET GUIDE</small><b>KSh 120k–180k</b></div></div>
            <div className="market-matched-row"><div className="market-avatar-stack"><span>ST</span><span>MK</span><span>+6</span></div><div><b>Private provider invitations</b><small>Illustrative matching by service and area</small></div></div>
            <div className="market-page-card-foot">This is sample content for a planned marketplace flow.</div>
          </div>
        </div>
      </section>
      <section className="market-opportunity-board" id="opportunities">
        <div className="market-board-heading"><div><p className="site-kicker">SAMPLE OPPORTUNITIES</p><h2>Different requests.<br /><em>Real work to explore.</em></h2><p>Illustrative RFQs, service requests, and project briefs show how opportunities could appear in Market.</p></div><div className="market-feed-status"><span /> EXAMPLE REQUESTS<br /><small>Sign up to see live opportunities</small></div></div>
        <div className="market-type-filters" role="group" aria-label="Filter sample opportunities">{opportunityTypes.map(type => <button key={type} type="button" className={selectedOpportunityType === type ? 'active' : ''} onClick={() => setSelectedOpportunityType(type)}>{type === 'ALL' ? 'All requests' : type}</button>)}</div>
        <div className="market-opportunity-grid">{visibleOpportunities.map(item => <article className="market-opportunity-card" key={item.id}>
          <div className={`market-opportunity-art market-art-${item.art}`} aria-hidden="true">
            <span className="market-art-sun" />
            {item.art === 'print' && <><span className="market-art-tote" /><span className="market-art-apron" /><span className="market-art-print-roll" /><span className="market-art-plant" /></>}
            {item.art === 'install' && <><span className="market-art-building"><i /><i /><i /></span><span className="market-art-ladder" /><span className="market-art-installer"><i /></span><span className="market-art-toolbox" /></>}
            {item.art === 'creative' && <><span className="market-art-board"><i /><i /><i /><b>BRAND<br />STUDIO</b></span><span className="market-art-cup" /><span className="market-art-pencil" /></>}
            <span className="market-art-ticket">{item.type}</span>
          </div>
          <div className="market-opportunity-content"><div className="market-opportunity-meta"><span className={`market-type-badge badge-${item.type.toLowerCase()}`}>{item.type} <i>{item.type === 'RFQ' ? 'Request for quotation' : item.type === 'RFS' ? 'Request for services' : 'Request for proposal'}</i></span><span className="market-sample-id">{item.id} · SAMPLE</span></div>
            <p className="market-opportunity-category">{item.category}</p><h3>{item.title}</h3><p className="market-opportunity-scope">{item.scope}</p>
            <div className="market-opportunity-facts"><div><small>LOCATION</small><b>{item.place}</b></div><div><small>BUDGET GUIDE</small><b>{item.budget}</b></div></div>
            <div className="market-opportunity-footer"><span>◷ &nbsp;{item.closes}</span><span>Invite-only concept</span></div>
          </div>
        </article>)}</div>
        <p className="market-feed-footnote">Request types and example details are mock data for product discussion. No application, invitation, or proposal is sent from this page.</p>
      </section>
      <section className="market-audience" id="how-market">
        <div className="market-audience-heading"><p className="site-kicker">HOW IT WORKS</p><h2>One marketplace.<br /><em>Two clear paths.</em></h2><p>The pilot concept is designed to make the next step simple for both the customer asking and the business responding.</p></div>
        <div className="market-audience-cards">
          <article><span className="market-audience-icon">⌕</span><p className="market-audience-kicker">FOR CUSTOMERS</p><h3>Describe the work you need.</h3><p>Share the scope, location, timing, and budget guide. Review proposals from businesses invited for the request, then choose who to work with.</p><a href="#customer-steps">Customer journey <span>↓</span></a></article>
          <article className="vendor-card"><span className="market-audience-icon">↗</span><p className="market-audience-kicker">FOR SERVICE BUSINESSES</p><h3>Get invited to work that fits.</h3><p>Show what your business does and where you work. Review private opportunities that match, then submit a clear proposal when you’re interested.</p><a href="#vendor-steps">Vendor journey <span>↓</span></a></article>
        </div>
      </section>
      <section className="market-journeys" id="vendor-steps">
        <div className="market-journey-heading"><p className="site-kicker">HOW TO BECOME A VENDOR</p><h2>Set up your profile.<br /><em>Be ready for the right invite.</em></h2><p>When the pilot opens, joining is expected to build on an iQuote business workspace. Here’s the proposed onboarding path.</p></div>
        <div className="market-vendor-steps">
          <article><span>01</span><h3>Create your business workspace</h3><p>Register for iQuote and add your business name and contact details.</p></article>
          <article><span>02</span><h3>Tell us what you offer</h3><p>Select services, categories, delivery areas, and the kind of work you can take on.</p></article>
          <article><span>03</span><h3>Review private invitations</h3><p>See the request scope and deadline before deciding whether to respond.</p></article>
          <article><span>04</span><h3>Send a clear proposal</h3><p>Share your price, timing, and approach. If selected, continue with the customer through iQuote.</p></article>
        </div>
        <div className="market-vendor-callout"><div><span className="market-direction-chip"><span>iQ</span> JOIN AS A SUPPLIER</span><h3>Create your supplier profile today.</h3><p>Add your service categories and coverage area, and start receiving invitations to submit proposals. Sign up for a free iQuote account to get started.</p></div><a className="market-back-link" href="/">Create a supplier account <span>↗</span></a></div>
      </section>
      <section className="market-customer-steps" id="customer-steps"><div><p className="site-kicker">FOR CUSTOMERS</p><h2>From a request to a confident choice.</h2></div><div className="market-customer-flow"><div><span>01</span><b>Post the essentials</b><small>Scope, location, budget guide, and deadline.</small></div><div><span>02</span><b>Compare proposals</b><small>Invited businesses respond privately.</small></div><div><span>03</span><b>Choose who to work with</b><small>Continue into a quote and delivery workflow.</small></div></div></section>
    </main>
    <footer className="site-footer"><a href="/" className="site-brand"><span className="site-brand-mark">iQ</span><span className="site-brand-word">i<span className="site-brand-q">Q</span>uote<span className="site-brand-dot">.</span></span></a><span>iQuote Market</span><a href="/">Return to iQuote</a></footer>
  </div>
}

function OnboardingAside() {
  return <aside className="onboarding-aside"><div className="aside-orbit orbit-one"/><div className="aside-orbit orbit-two"/><div className="aside-content"><div className="aside-quote-mark">“</div><p className="aside-quote">A clear quote turns good work into a confident yes.</p><p className="aside-caption">YOUR WORK, PRESENTED WELL.</p><div className="aside-card"><span className="aside-card-icon">✓</span><div><b>One link. A clear next step.</b><small>Your customer can review, respond, and keep things moving.</small></div><span className="aside-arrow">↗</span></div></div><div className="aside-bottom"><span>iQ</span><p>Thoughtful quoting for<br />businesses on the move.</p><small>BUILT FOR THE WAY YOU WORK</small></div></aside>
}
