import { useCallback, useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react'
import { apiRequest } from './api'
import DataTransferPanel from './DataTransferPanel'

type ContactCategory = { id: string; name: string; color: string }
type Contact = {
  id: string; name: string; company: string | null; email: string | null; phone: string | null
  source: string | null; notes: string | null; archivedAt: string | null; roles: string[]
  categories: ContactCategory[]; conversationCount: number
}
type ContactForm = { id: string; name: string; company: string; email: string; phone: string; source: string; notes: string; categoryIds: string[]; roles: string[] }
type Props = { user: { teamRole?: string }; roleFilter?: 'ALL' | 'CUSTOMER'; onCustomersChanged: () => void }
const blankForm: ContactForm = { id: '', name: '', company: '', email: '', phone: '', source: '', notes: '', categoryIds: [], roles: [] }

export default function ContactsModule({ user, roleFilter = 'ALL', onCustomersChanged }: Props) {
  const [contacts, setContacts] = useState<Contact[]>([])
  const [categories, setCategories] = useState<ContactCategory[]>([])
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [page, setPage] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const [form, setForm] = useState<ContactForm | null>(null)
  const [categoryName, setCategoryName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const canManage = user.teamRole === 'OWNER' || user.teamRole === 'ADMIN'

  const load = useCallback(async () => {
    const params = new URLSearchParams({ search, categoryId, archived: String(showArchived), page: String(page), limit: '100', ...(roleFilter === 'ALL' ? {} : { role: roleFilter }) })
    const result = await apiRequest<{ contacts: Contact[]; categories: ContactCategory[]; totalCount: number }>(`/api/contacts?${params}`)
    setContacts(result.contacts)
    setCategories(result.categories)
    setTotalCount(result.totalCount)
  }, [search, categoryId, showArchived, page, roleFilter])

  useEffect(() => { void load().catch((e) => setError(e instanceof Error ? e.message : 'Could not load contacts.')) }, [load])
  const totalByRole = useMemo(() => ({ customers: contacts.filter((c) => c.roles.includes('CUSTOMER')).length, suppliers: contacts.filter((c) => c.roles.includes('SUPPLIER')).length }), [contacts])
  const updateForm = (key: keyof ContactForm, value: string | string[]) => setForm((current) => current ? { ...current, [key]: value } : current)

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!form) return
    setBusy(true); setError('')
    try {
      const payload = { name: form.name, company: form.company, email: form.email, phone: form.phone, source: form.source, notes: form.notes, categoryIds: form.categoryIds, roles: form.roles }
      await apiRequest(form.id ? `/api/contacts/${encodeURIComponent(form.id)}` : '/api/contacts', { method: form.id ? 'PUT' : 'POST', body: JSON.stringify(payload) })
      setForm(null); await load(); onCustomersChanged()
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save contact.') }
    finally { setBusy(false) }
  }
  const addCategory = async (event: FormEvent) => {
    event.preventDefault()
    if (!categoryName.trim()) return
    try { await apiRequest('/api/contact-categories', { method: 'POST', body: JSON.stringify({ name: categoryName.trim() }) }); setCategoryName(''); await load() }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not add category.') }
  }
  const archive = async (contact: Contact) => {
    if (!window.confirm(`Archive ${contact.name}?`)) return
    try { await apiRequest(`/api/contacts/${encodeURIComponent(contact.id)}/archive`, { method: 'POST' }); await load(); onCustomersChanged() }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not archive contact.') }
  }
  const restore = async (contact: Contact) => {
    try { await apiRequest(`/api/contacts/${encodeURIComponent(contact.id)}/restore`, { method: 'POST' }); await load(); onCustomersChanged() }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not restore contact.') }
  }

  return <section className="workspace-content contacts-module">
    <div className="contacts-heading list-toolbar"><div><p className="workspace-eyebrow">People and organisations</p><h2>{roleFilter === 'CUSTOMER' ? 'Customers' : 'Contacts'}</h2><p>{roleFilter === 'CUSTOMER' ? 'Customers connected to your quotes and business conversations.' : 'One directory for customers, suppliers, and the people who message your business.'}</p></div><div className="contacts-actions"><DataTransferPanel kind="customers" search={search} enabled={canManage} onImported={() => { void load(); onCustomersChanged() }} /><button className="button button-primary" type="button" onClick={() => setForm({ ...blankForm })} disabled={!canManage}>＋ Add contact</button></div></div>
    <div className="contacts-summary"><article><strong>{totalCount}</strong><span>{showArchived ? 'Contacts including archived' : 'People & organisations'}</span></article><article><strong>{totalByRole.customers}</strong><span>Customers on this page</span></article><article><strong>{totalByRole.suppliers}</strong><span>Suppliers on this page</span></article><article><strong>{contacts.reduce((sum, c) => sum + c.conversationCount, 0)}</strong><span>Conversations on this page</span></article></div>
    {error && <div className="workspace-alert" role="alert">{error}<button type="button" onClick={() => setError('')}>×</button></div>}
    <div className="contacts-tools"><input className="input-control" value={search} onChange={(event) => { setPage(1); setSearch(event.target.value) }} placeholder="Search name, company, email, phone" aria-label="Search contacts" /><select className="input-control" value={categoryId} onChange={(event) => { setPage(1); setCategoryId(event.target.value) }}><option value="">All categories</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select><label className="contacts-archived-toggle"><input type="checkbox" checked={showArchived} onChange={(event) => { setPage(1); setShowArchived(event.target.checked) }} /> Include archived</label></div>
    {canManage && <form className="contacts-category-form" onSubmit={(event) => void addCategory(event)}><span>Categories</span><small>Group contacts for follow-up, campaigns, or account management.</small><input className="input-control" value={categoryName} maxLength={60} onChange={(event) => setCategoryName(event.target.value)} placeholder="Add a category, e.g. Schools" /><button className="button button-secondary" type="submit">Add category</button><div className="contacts-category-chips">{categories.map((category) => <span key={category.id} style={{ '--contact-color': category.color } as CSSProperties}>{category.name}</span>)}</div></form>}
    <div className="workspace-panel contacts-table-panel"><div className="table-scroll"><table className="data-table"><thead><tr><th>Contact</th><th>Contact details</th><th>Categories</th><th>Linked records</th><th>Activity</th><th /></tr></thead><tbody>{contacts.map((contact) => <tr key={contact.id}><td><strong>{contact.name}</strong>{contact.company && <small>{contact.company}</small>}{contact.source && <small>Source: {contact.source.replaceAll('_', ' ').toLowerCase()}</small>}</td><td>{contact.email && <a href={`mailto:${contact.email}`}>{contact.email}</a>}{contact.phone && <small>{contact.phone}</small>}{!contact.email && !contact.phone && '—'}</td><td><div className="contacts-category-chips">{contact.categories.map((category) => <span key={category.id} style={{ '--contact-color': category.color } as CSSProperties}>{category.name}</span>)}</div></td><td><div className="contacts-role-chips">{contact.roles.map((role) => <span key={role}>{role === 'CUSTOMER' ? 'Customer' : 'Supplier'}</span>)}{contact.roles.length === 0 && <small>Directory contact</small>}</div></td><td>{contact.conversationCount ? `${contact.conversationCount} conversations` : 'No messages yet'}</td><td><div className="contacts-row-actions"><button className="quiet-button" type="button" onClick={() => setForm({ id: contact.id, name: contact.name, company: contact.company ?? '', email: contact.email ?? '', phone: contact.phone ?? '', source: contact.source ?? '', notes: contact.notes ?? '', categoryIds: contact.categories.map((c) => c.id), roles: contact.roles })} disabled={!canManage}>Edit</button>{contact.archivedAt ? <button className="quiet-button" type="button" onClick={() => void restore(contact)} disabled={!canManage}>Restore</button> : <button className="quiet-button danger-button" type="button" onClick={() => void archive(contact)} disabled={!canManage}>Archive</button>}</div></td></tr>)}</tbody></table></div>{contacts.length === 0 && <div className="contacts-empty"><strong>No contacts match these filters.</strong><p>Customers, suppliers, quote recipients, and messaging contacts are collected in this directory.</p></div>}<div className="contacts-pagination"><span>{totalCount ? `Showing ${(page - 1) * 100 + 1}–${(page - 1) * 100 + contacts.length} of ${totalCount}` : 'No contacts to show'}</span><div><button className="button button-secondary" type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button><button className="button button-secondary" type="button" disabled={page * 100 >= totalCount} onClick={() => setPage((current) => current + 1)}>Next</button></div></div></div>
    {form && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setForm(null) }}><form className="workspace-modal contacts-form-modal" onSubmit={(event) => void save(event)}><div className="modal-heading"><div><p className="workspace-eyebrow">Contact record</p><h2>{form.id ? 'Edit contact' : 'Add contact'}</h2></div><button className="quiet-button" type="button" onClick={() => setForm(null)}>×</button></div><label>Name<input className="input-control" required maxLength={200} value={form.name} onChange={(e) => updateForm('name', e.target.value)} /></label><label>Company<input className="input-control" value={form.company} onChange={(e) => updateForm('company', e.target.value)} /></label><div className="contacts-form-grid"><label>Email<input className="input-control" type="email" value={form.email} onChange={(e) => updateForm('email', e.target.value)} /></label><label>Phone<input className="input-control" value={form.phone} onChange={(e) => updateForm('phone', e.target.value)} /></label></div><fieldset className="contacts-form-categories"><legend>Relationship types</legend>{[['CUSTOMER', 'Customer'], ['SUPPLIER', 'Supplier']].map(([value, label]) => <label key={value}><input type="checkbox" checked={form.roles.includes(value)} disabled={form.id !== '' && form.roles.includes(value)} onChange={(event) => updateForm('roles', event.target.checked ? [...form.roles, value] : form.roles.filter((role) => role !== value))} />{label}</label>)}<small>Linked customer and supplier records support quoting and purchasing. Existing links stay attached to their history.</small></fieldset><label>Source<input className="input-control" value={form.source} onChange={(e) => updateForm('source', e.target.value)} placeholder="Referral, WhatsApp, marketplace…" /></label><label>Notes<textarea className="input-control" rows={3} value={form.notes} onChange={(e) => updateForm('notes', e.target.value)} /></label><fieldset className="contacts-form-categories"><legend>Categories</legend>{categories.map((category) => <label key={category.id}><input type="checkbox" checked={form.categoryIds.includes(category.id)} onChange={(e) => updateForm('categoryIds', e.target.checked ? [...form.categoryIds, category.id] : form.categoryIds.filter((id) => id !== category.id))} />{category.name}</label>)}</fieldset><div className="modal-actions"><button type="button" className="button button-secondary" onClick={() => setForm(null)}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save contact'}</button></div></form></div>}
  </section>
}
