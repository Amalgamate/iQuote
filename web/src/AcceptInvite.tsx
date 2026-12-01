import { useState, useEffect } from 'react'

interface InviteDetails {
  email: string
  role: string
  organisation: { id: string; name: string; logoUrl?: string }
  expiresAt: string
}

export default function AcceptInvite() {
  const token = new URLSearchParams(window.location.search).get('token') ?? ''
  const [details, setDetails] = useState<InviteDetails | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'done'>('loading')
  const [errorMsg, setErrorMsg] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!token) { setStatus('error'); setErrorMsg('Invalid invitation link.'); return }
    fetch(`/api/team/accept-invite?token=${encodeURIComponent(token)}`)
      .then(r => r.json().then(d => ({ ok: r.ok, data: d })))
      .then(({ ok, data }) => {
        if (!ok) { setStatus('error'); setErrorMsg(data.message ?? 'Invitation not found.') }
        else { setDetails(data); setStatus('ready') }
      })
      .catch(() => { setStatus('error'); setErrorMsg('Could not load invitation.') })
  }, [token])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const r = await fetch('/api/team/accept-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, name: name || undefined, password: password || undefined }),
      })
      const d = await r.json()
      if (!r.ok) { setErrorMsg(d.message ?? 'Failed to accept invitation.'); return }
      setStatus('done')
      setTimeout(() => { window.location.href = '/' }, 2000)
    } catch { setErrorMsg('Network error. Please try again.') }
    finally { setBusy(false) }
  }

  return (
    <div style={{minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fbfcfa', fontFamily: 'Inter, system-ui, sans-serif', padding: '24px'}}>
      <div style={{background: '#fff', border: '1px solid #e5e7eb', borderRadius: 16, padding: '40px 36px', maxWidth: 420, width: '100%', boxShadow: '0 4px 24px rgba(0,0,0,0.07)'}}>
        <div style={{marginBottom: 24, textAlign: 'center'}}>
          <span style={{fontSize: '1.5rem', fontWeight: 800, color: '#176b4b'}}>iQ</span>
          <span style={{fontSize: '1rem', fontWeight: 600, color: '#374151', marginLeft: 4}}>uote</span>
        </div>
        {status === 'loading' && <p style={{textAlign: 'center', color: '#9ca3af'}}>Loading invitation...</p>}
        {status === 'error' && (
          <div style={{textAlign: 'center'}}>
            <p style={{color: '#dc2626', marginBottom: 20}}>{errorMsg}</p>
            <a href="/" style={{color: '#176b4b'}}>Go to homepage</a>
          </div>
        )}
        {status === 'done' && (
          <div style={{textAlign: 'center'}}>
            <div style={{fontSize: '2rem', marginBottom: 12}}>✓</div>
            <h2 style={{color: '#0f172a', margin: '0 0 8px'}}>You're in!</h2>
            <p style={{color: '#6b7280', fontSize: '0.875rem'}}>Redirecting to your workspace...</p>
          </div>
        )}
        {status === 'ready' && details && (
          <form onSubmit={submit}>
            <h2 style={{fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', margin: '0 0 6px'}}>
              Join {details.organisation.name}
            </h2>
            <p style={{color: '#6b7280', fontSize: '0.875rem', margin: '0 0 24px'}}>
              You've been invited as <strong>{details.role}</strong> to {details.organisation.name}.
            </p>
            <div style={{marginBottom: 14}}>
              <label style={{display: 'block', fontSize: '0.85rem', fontWeight: 500, color: '#374151', marginBottom: 4}}>Your name <span style={{color: '#9ca3af', fontWeight: 400}}>(if creating a new account)</span></label>
              <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Jane Kamau" style={{width: '100%', padding: '9px 12px', border: '1px solid #e5e7eb', borderRadius: 8, fontSize: '0.9rem', boxSizing: 'border-box' as const}} />
            </div>
            <div style={{marginBottom: 20}}>
              <label style={{display: 'block', fontSize: '0.85rem', fontWeight: 500, color: '#374151', marginBottom: 4}}>Password <span style={{color: '#9ca3af', fontWeight: 400}}>(if creating a new account)</span></label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 8 characters" style={{width: '100%', padding: '9px 12px', border: '1px solid #e5e7eb', borderRadius: 8, fontSize: '0.9rem', boxSizing: 'border-box' as const}} />
            </div>
            {errorMsg && <p style={{color: '#dc2626', fontSize: '0.875rem', marginBottom: 12}}>{errorMsg}</p>}
            <button type="submit" disabled={busy} style={{width: '100%', padding: '11px', background: '#176b4b', color: '#fff', border: 'none', borderRadius: 8, fontSize: '0.9rem', fontWeight: 600, cursor: busy ? 'not-allowed' : 'pointer'}}>
              {busy ? 'Joining...' : `Join ${details.organisation.name} →`}
            </button>
            <p style={{textAlign: 'center', marginTop: 14, fontSize: '0.78rem', color: '#9ca3af'}}>
              Already have an account? Leave name and password blank and click Join.
            </p>
          </form>
        )}
      </div>
    </div>
  )
}
