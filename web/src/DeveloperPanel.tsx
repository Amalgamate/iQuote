import { useEffect, useState, type FormEvent } from 'react'
import { apiRequest } from './api'

type ApiKey = {
  id: string
  name: string
  prefix: string
  scopes: string[]
  lastUsedAt: string | null
  expiresAt: string | null
  revokedAt: string | null
  createdAt: string
}

const availableScopes = ['quotes:read', 'quotes:write', 'products:read']

export default function DeveloperPanel({ enabled }: { enabled: boolean }) {
  const [keys, setKeys] = useState<ApiKey[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [name, setName] = useState('')
  const [scopes, setScopes] = useState<string[]>(['quotes:read'])
  const [expiresAt, setExpiresAt] = useState('')
  const [createdKey, setCreatedKey] = useState('')
  const [saving, setSaving] = useState(false)

  const load = async () => {
    if (!enabled) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const response = await apiRequest<{ apiKeys: ApiKey[] }>('/api/developer/keys')
      setKeys(response.apiKeys)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load developer keys.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [enabled])

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const response = await apiRequest<{ apiKey: ApiKey & { key: string } }>('/api/developer/keys', {
        method: 'POST',
        body: JSON.stringify({ name, scopes, expiresAt: expiresAt || undefined }),
      })
      setCreatedKey(response.apiKey.key)
      setName('')
      setScopes(['quotes:read'])
      setExpiresAt('')
      setShowForm(false)
      await load()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to create API key.')
    } finally {
      setSaving(false)
    }
  }

  const revoke = async (key: ApiKey) => {
    if (!window.confirm(`Revoke "${key.name}"? Applications using it will lose access immediately.`)) return
    try {
      await apiRequest(`/api/developer/keys/${key.id}`, { method: 'DELETE' })
      await load()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to revoke API key.')
    }
  }

  return (
    <section className="workspace-content">
      {!enabled ? (
        <div className="workspace-panel settings-form"><p className="workspace-eyebrow">Growth feature</p><h2>Developer API</h2><p>Create scoped API keys to connect your workspace to other tools. Upgrade to Growth to manage developer keys.</p></div>
      ) : (
        <>
          <div className="list-toolbar"><div><p className="workspace-eyebrow">Integrations</p><h2>Developer API</h2></div><button type="button" className="button button-primary" onClick={() => setShowForm(true)}>Create API key</button></div>
          <p className="section-description">Keys grant only the scopes you select. Copy a new key now; it will not be displayed again.</p>
          {error && <div className="workspace-alert" role="alert"><span>{error}</span><button type="button" onClick={() => setError('')} aria-label="Dismiss">×</button></div>}
          <section className="workspace-panel">
            {loading ? <p className="save-feedback">Loading API keys…</p> : keys.length === 0 ? <div className="empty-state"><h3>No API keys</h3><p>Create a key when you are ready to connect an integration.</p></div> : (
              <div className="table-scroll"><table className="data-table">
                <thead><tr><th>Name</th><th>Key prefix</th><th>Scopes</th><th>Last used</th><th>Expires</th><th>Status</th><th /></tr></thead>
                <tbody>{keys.map((key) => (
                  <tr key={key.id}>
                    <td>{key.name}</td><td><code>iq_live_{key.prefix}…</code></td><td>{key.scopes.join(', ')}</td>
                    <td>{key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleString() : 'Never'}</td>
                    <td>{key.expiresAt ? new Date(key.expiresAt).toLocaleDateString() : 'No expiry'}</td>
                    <td>{key.revokedAt ? 'Revoked' : 'Active'}</td>
                    <td>{!key.revokedAt && <button className="quiet-button danger-button" type="button" onClick={() => void revoke(key)}>Revoke</button>}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </section>
          {showForm && <div className="modal-backdrop" role="presentation" onClick={() => setShowForm(false)}>
            <form className="workspace-modal" role="dialog" aria-modal="true" aria-labelledby="developer-key-title" onSubmit={(event) => void create(event)} onClick={(event) => event.stopPropagation()}>
              <div className="modal-header"><div><p className="workspace-eyebrow">Developer API</p><h2 id="developer-key-title">Create API key</h2></div><button type="button" className="modal-close" aria-label="Close" onClick={() => setShowForm(false)}>×</button></div>
              <label className="field-label">Key name<input className="input-control" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Inventory sync" /></label>
              <fieldset className="scope-options"><legend>Permissions</legend>{availableScopes.map((scope) => <label key={scope}><input type="checkbox" checked={scopes.includes(scope)} onChange={(event) => setScopes((current) => event.target.checked ? [...current, scope] : current.filter((value) => value !== scope))} /> {scope}</label>)}</fieldset>
              <label className="field-label">Optional expiry date<input className="input-control" type="date" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} /></label>
              <div className="settings-footer"><button type="button" className="button button-secondary" onClick={() => setShowForm(false)}>Cancel</button><button type="submit" className="button button-primary" disabled={saving || scopes.length === 0}>{saving ? 'Creating…' : 'Create key'}</button></div>
            </form>
          </div>}
          {createdKey && <div className="modal-backdrop" role="presentation" onClick={() => setCreatedKey('')}>
            <section className="workspace-modal" role="dialog" aria-modal="true" aria-labelledby="new-key-title" onClick={(event) => event.stopPropagation()}>
              <div className="modal-header"><div><p className="workspace-eyebrow">Copy now</p><h2 id="new-key-title">API key created</h2></div><button type="button" className="modal-close" aria-label="Close" onClick={() => setCreatedKey('')}>×</button></div>
              <p>This key will not be shown again. Store it somewhere safe before closing this window.</p>
              <code className="one-time-secret">{createdKey}</code>
              <button type="button" className="button button-primary" onClick={() => void navigator.clipboard.writeText(createdKey).catch(() => setError('Copy was blocked. Select and copy the key manually.'))}>Copy key</button>
            </section>
          </div>}
        </>
      )}
    </section>
  )
}
