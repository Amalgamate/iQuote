import { useEffect, useState, type FormEvent } from 'react'
import { apiRequest } from './api'

type IndustryItem = { id: string; name: string; category: string; subcategory: string | null; kind: string; unit: string; defaultPrice: number; description: string | null; publisher: string | null; gradeLevel: string | null; sortOrder: number }
type IndustryTemplate = { id: string; name: string; description: string; workflow: string; lineItems: Array<{ description: string; unit: string }>; defaultNotes: string | null; defaultTerms: string | null }
type IndustryPack = { id: string; slug: string; name: string; matchKeywords: string[]; active: boolean; sortOrder: number; items: IndustryItem[]; templates: IndustryTemplate[] }
type ItemDraft = { name: string; category: string; kind: 'SERVICE' | 'PRODUCT'; unit: string; defaultPrice: string; description: string }

const emptyItem: ItemDraft = { name: '', category: '', kind: 'SERVICE', unit: 'job', defaultPrice: '0', description: '' }

export default function IndustryPacksAdmin() {
  const [packs, setPacks] = useState<IndustryPack[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [templatesJson, setTemplatesJson] = useState('[]')
  const [newPack, setNewPack] = useState({ slug: '', name: '', matchKeywords: '' })
  const [itemDraft, setItemDraft] = useState<ItemDraft>(emptyItem)

  const loadPacks = async (preferredId = selectedId) => {
    setLoading(true)
    try {
      const response = await apiRequest<{ packs: IndustryPack[] }>('/api/superadmin/industry-packs')
      setPacks(response.packs)
      setSelectedId(response.packs.some((pack) => pack.id === preferredId) ? preferredId : response.packs[0]?.id ?? '')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not load industry packs.')
    } finally { setLoading(false) }
  }

  useEffect(() => { void loadPacks('') }, [])

  const selected = packs.find((pack) => pack.id === selectedId) ?? null

  useEffect(() => {
    if (!selected) return
    setTemplatesJson(JSON.stringify(selected.templates.map(({ name, description, workflow, lineItems, defaultNotes, defaultTerms }) => ({ name, description, workflow, lineItems, defaultNotes, defaultTerms })), null, 2))
  }, [selectedId, selected?.templates])

  const createPack = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      const response = await apiRequest<{ pack: IndustryPack }>('/api/superadmin/industry-packs', { method: 'POST', body: JSON.stringify({ slug: newPack.slug, name: newPack.name, matchKeywords: newPack.matchKeywords.split(',').map((keyword) => keyword.trim()).filter(Boolean) }) })
      setNewPack({ slug: '', name: '', matchKeywords: '' })
      setMessage('Industry pack created.')
      await loadPacks(response.pack.id)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not create this industry pack.')
    } finally { setBusy(false) }
  }

  const savePack = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selected) return
    const form = new FormData(event.currentTarget)
    let templates: unknown
    try {
      templates = JSON.parse(templatesJson)
      if (!Array.isArray(templates)) throw new Error('Templates must be a JSON array.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Templates JSON is invalid.')
      return
    }
    setBusy(true)
    setMessage('')
    try {
      await apiRequest(`/api/superadmin/industry-packs/${encodeURIComponent(selected.id)}`, { method: 'PUT', body: JSON.stringify({ name: String(form.get('name') ?? ''), slug: String(form.get('slug') ?? ''), matchKeywords: String(form.get('matchKeywords') ?? '').split(',').map((keyword) => keyword.trim()).filter(Boolean), active: form.get('active') === 'on', sortOrder: Number(form.get('sortOrder')), templates }) })
      setMessage('Industry pack saved.')
      await loadPacks(selected.id)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save this industry pack.')
    } finally { setBusy(false) }
  }

  const addItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selected) return
    setBusy(true)
    setMessage('')
    try {
      await apiRequest(`/api/superadmin/industry-packs/${encodeURIComponent(selected.id)}/items`, { method: 'POST', body: JSON.stringify({ ...itemDraft, defaultPrice: Number(itemDraft.defaultPrice) }) })
      setItemDraft(emptyItem)
      setMessage('Starter item added.')
      await loadPacks(selected.id)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not add this starter item.')
    } finally { setBusy(false) }
  }

  const deleteItem = async (item: IndustryItem) => {
    if (!selected || !window.confirm(`Remove “${item.name}” from ${selected.name}? Existing workspace catalog items will not be changed.`)) return
    setBusy(true)
    setMessage('')
    try {
      await apiRequest(`/api/superadmin/industry-packs/${encodeURIComponent(selected.id)}/items/${encodeURIComponent(item.id)}`, { method: 'DELETE' })
      setMessage('Starter item removed.')
      await loadPacks(selected.id)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not remove this starter item.')
    } finally { setBusy(false) }
  }

  return <section className="workspace-content">
    <div className="list-toolbar"><div><p className="workspace-eyebrow">Signup and workspace defaults</p><h2>Industry packs</h2><p>Manage the business types, matching keywords, and starter catalog items used for new workspaces.</p></div><span className="workspace-eyebrow">{packs.length} packs</span></div>
    <form className="workspace-panel" onSubmit={(event) => void createPack(event)} style={{ padding: 18, display: 'grid', gap: 12 }}>
      <h3 style={{ margin: 0 }}>Add a business type</h3>
      <div className="admin-ncba-fields"><label>Slug<input className="input-control" required pattern="[a-z0-9]+([\-_][a-z0-9]+)*" value={newPack.slug} onChange={(event) => setNewPack((current) => ({ ...current, slug: event.target.value }))} placeholder="e.g. auto_repair" /></label><label>Display name<input className="input-control" required maxLength={100} value={newPack.name} onChange={(event) => setNewPack((current) => ({ ...current, name: event.target.value }))} placeholder="e.g. Auto Repair / Garage" /></label><label>Match keywords<input className="input-control" required value={newPack.matchKeywords} onChange={(event) => setNewPack((current) => ({ ...current, matchKeywords: event.target.value }))} placeholder="comma-separated aliases" /></label></div>
      <button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Create business type'}</button>
    </form>
    <div className="filter-row"><label className="workspace-eyebrow" htmlFor="industry-pack-select">Select pack</label><select id="industry-pack-select" className="input-control" value={selectedId} onChange={(event) => setSelectedId(event.target.value)}><option value="">Choose a pack</option>{packs.map((pack) => <option key={pack.id} value={pack.id}>{pack.name}{pack.active ? '' : ' · inactive'}</option>)}</select><button type="button" className="quiet-button" onClick={() => void loadPacks()} disabled={loading}>Refresh</button></div>
    {loading ? <div className="workspace-loading">Loading industry packs…</div> : selected && <>
      <form className="workspace-panel" onSubmit={(event) => void savePack(event)} style={{ padding: 18, display: 'grid', gap: 12 }}>
        <div className="admin-ncba-fields"><label>Display name<input className="input-control" name="name" required maxLength={100} defaultValue={selected.name} key={`${selected.id}-${selected.name}`} /></label><label>Slug<input className="input-control" name="slug" required pattern="[a-z0-9]+([\-_][a-z0-9]+)*" defaultValue={selected.slug} key={`${selected.id}-${selected.slug}`} /></label><label>Match keywords<input className="input-control" name="matchKeywords" required defaultValue={selected.matchKeywords.join(', ')} key={`${selected.id}-${selected.matchKeywords.join('|')}`} /></label><label>Sort order<input className="input-control" name="sortOrder" type="number" step="1" defaultValue={selected.sortOrder} key={`${selected.id}-${selected.sortOrder}`} /></label></div>
        <label><input type="checkbox" name="active" defaultChecked={selected.active} key={`${selected.id}-${selected.active}`} /> Active in signup and workspace settings</label>
        <button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save pack settings'}</button>
      </form>
      <section className="workspace-panel quote-list-panel"><div className="list-toolbar"><div><h3>{selected.name} starter catalog</h3><p>These items seed new workspaces. Editing a pack does not rewrite existing tenant catalogs.</p></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Item</th><th>Category</th><th>Kind</th><th>Unit</th><th>Default price</th><th></th></tr></thead><tbody>{selected.items.map((item) => <tr key={item.id}><td><strong>{item.name}</strong>{item.description && <small>{item.description}</small>}</td><td>{item.category}{item.subcategory ? <small>{item.subcategory}</small> : null}</td><td>{item.kind}</td><td>{item.unit}</td><td>{item.defaultPrice.toLocaleString('en-KE')}</td><td><button type="button" className="dashboard-text-link danger-text" disabled={busy} onClick={() => void deleteItem(item)}>Remove</button></td></tr>)}</tbody></table></div>{!selected.items.length && <div className="panel-empty">No starter catalog items in this pack yet.</div>}</section>
      <form className="workspace-panel" onSubmit={(event) => void addItem(event)} style={{ padding: 18, display: 'grid', gap: 12 }}>
        <h3 style={{ margin: 0 }}>Add starter item</h3>
        <div className="admin-ncba-fields"><label>Name<input className="input-control" required value={itemDraft.name} onChange={(event) => setItemDraft((current) => ({ ...current, name: event.target.value }))} /></label><label>Category<input className="input-control" required value={itemDraft.category} onChange={(event) => setItemDraft((current) => ({ ...current, category: event.target.value }))} /></label><label>Type<select className="input-control" value={itemDraft.kind} onChange={(event) => setItemDraft((current) => ({ ...current, kind: event.target.value as ItemDraft['kind'] }))}><option value="SERVICE">Service</option><option value="PRODUCT">Product</option></select></label><label>Unit<input className="input-control" required value={itemDraft.unit} onChange={(event) => setItemDraft((current) => ({ ...current, unit: event.target.value }))} /></label><label>Default price<input className="input-control" type="number" min="0" step="0.01" required value={itemDraft.defaultPrice} onChange={(event) => setItemDraft((current) => ({ ...current, defaultPrice: event.target.value }))} /></label><label>Description<input className="input-control" value={itemDraft.description} onChange={(event) => setItemDraft((current) => ({ ...current, description: event.target.value }))} /></label></div>
        <button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Add starter item'}</button>
      </form>
      <section className="workspace-panel" style={{ padding: 18 }}><h3>Starter quote templates ({selected.templates.length})</h3><p>Templates are stored with the pack and used when a workspace is created. Existing workspaces keep their own copied templates.</p><ul>{selected.templates.map((template) => <li key={template.id}><strong>{template.name}</strong> · {template.workflow}<small style={{ display: 'block' }}>{template.description}</small></li>)}</ul></section>
      <section className="workspace-panel" style={{ padding: 18, display: 'grid', gap: 10 }}><label htmlFor="industry-pack-templates"><strong>Edit templates (JSON)</strong></label><p>Each template needs a name, description, workflow, lineItems array, and optional defaultNotes/defaultTerms. Saving pack settings replaces this pack’s template list.</p><textarea id="industry-pack-templates" className="input-control" rows={12} spellCheck={false} value={templatesJson} onChange={(event) => setTemplatesJson(event.target.value)} /></section>
    </>}
    {message && <p role="status" className="workspace-eyebrow">{message}</p>}
  </section>
}
