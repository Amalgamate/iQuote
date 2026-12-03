import { useEffect, useState } from 'react'
import { apiRequest, formatMoney } from './api'

type AccountingData = {
  range: string
  from: string
  to: string
  incomeByCurrency: Record<string, number>
  expensesByCurrency: Record<string, number>
  receivablesByCurrency: Record<string, number>
  payments: Array<{ id: string; receiptNumber: string; invoiceNumber: string; customer: string; date: string; currency: string; amount: number; refunded: number; method: string }>
  expenses: Array<{ id: string; projectId: string; project: string; category: string; description: string; date: string; currency: string; amount: number }>
}

type View = 'profit-loss' | 'expenses' | 'chart-of-accounts'

export default function FinancePanel({ view, onNavigate }: { view: View; onNavigate: (page: string) => void }) {
  const [range, setRange] = useState('month')
  const [data, setData] = useState<AccountingData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    void apiRequest<AccountingData>(`/api/finance/accounting?range=${range}`).then((result) => { if (active) setData(result) }).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load finance records.') }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [range])

  const title = view === 'profit-loss' ? 'Profit & loss' : view === 'expenses' ? 'Expenses' : 'Chart of accounts'
  const currencies = [...new Set([...Object.keys(data?.incomeByCurrency ?? {}), ...Object.keys(data?.expensesByCurrency ?? {}), ...Object.keys(data?.receivablesByCurrency ?? {})])].sort()
  const formatDate = (date: string) => new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(date))

  return <section className="workspace-content finance-page">
    <div className="list-toolbar"><div><p className="workspace-eyebrow">Finance</p><h2>{title}</h2><p>{view === 'profit-loss' ? 'Cash received less recorded project expenses for the selected period.' : view === 'expenses' ? 'Project costs recorded against active projects.' : 'The account groups currently represented by your business records.'}</p></div><label className="workspace-eyebrow">Period<select className="input-control" value={range} onChange={(event) => setRange(event.target.value)}><option value="month">This month</option><option value="quarter">This quarter</option><option value="year">This year</option></select></label></div>
    {loading && <div className="workspace-loading">Loading finance records…</div>}
    {error && <div className="workspace-alert" role="alert">{error}</div>}
    {!loading && !error && data && view === 'profit-loss' && <>
      <section className="workspace-panel finance-note"><strong>Simple cash view</strong><span>Income uses recorded customer payments net of refunds. Expenses include costs recorded against projects. Add non-project expenses and account mappings to get a complete statutory profit and loss statement.</span></section>
      <div className="finance-summary-grid">{currencies.length ? currencies.map((currency, index) => { const income = data.incomeByCurrency[currency] ?? 0; const expense = data.expensesByCurrency[currency] ?? 0; return <article className={`workspace-panel finance-summary-card finance-tone-${index % 4}`} key={currency}><span>{currency} · operating cash result</span><strong className={income - expense >= 0 ? 'amount-positive' : 'amount-negative'}>{formatMoney(income - expense, currency)}</strong><small>{formatMoney(income, currency)} received − {formatMoney(expense, currency)} project expenses</small></article> }) : <section className="workspace-panel panel-empty">No income or project expenses recorded for this period.</section>}</div>
      <section className="workspace-panel"><div className="panel-heading"><div><h3>Income, expenses &amp; result</h3><p>Each currency is shown separately.</p></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Currency</th><th>Cash received</th><th>Project expenses</th><th>Operating cash result</th><th>Outstanding invoices</th></tr></thead><tbody>{currencies.map((currency) => { const income = data.incomeByCurrency[currency] ?? 0; const expense = data.expensesByCurrency[currency] ?? 0; return <tr key={currency}><td><strong>{currency}</strong></td><td>{formatMoney(income, currency)}</td><td>{formatMoney(expense, currency)}</td><td className={income - expense >= 0 ? 'amount-positive' : 'amount-negative'}>{formatMoney(income - expense, currency)}</td><td>{formatMoney(data.receivablesByCurrency[currency] ?? 0, currency)}</td></tr> })}</tbody></table></div></section>
      <section className="workspace-panel"><div className="panel-heading"><div><h3>Cash received</h3><p>Payments received in the selected period.</p></div><button className="dashboard-text-link" type="button" onClick={() => onNavigate('invoices')}>View invoices →</button></div>{data.payments.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Receipt</th><th>Invoice</th><th>Customer</th><th>Method</th><th>Net amount</th></tr></thead><tbody>{data.payments.map((payment) => <tr key={payment.id}><td>{formatDate(payment.date)}</td><td>{payment.receiptNumber}</td><td>{payment.invoiceNumber}</td><td>{payment.customer}</td><td>{payment.method.replaceAll('_', ' ')}</td><td>{formatMoney(payment.amount - payment.refunded, payment.currency)}</td></tr>)}</tbody></table></div> : <div className="panel-empty">No payments recorded in this period.</div>}</section>
    </>}
    {!loading && !error && data && view === 'expenses' && <>
      <section className="workspace-panel finance-note"><strong>Expense capture</strong><span>These expenses are the costs recorded inside each project. Use Projects to add a cost. Standalone expenses such as rent or utilities are not yet recorded in iQuote.</span><button className="button button-secondary" type="button" onClick={() => onNavigate('jobs')}>Open projects</button></section>
      <section className="workspace-panel"><div className="panel-heading"><div><h3>Recorded project expenses</h3><p>Amounts stay grouped by currency.</p></div></div>{data.expenses.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Project</th><th>Category</th><th>Description</th><th>Amount</th></tr></thead><tbody>{data.expenses.map((expense) => <tr key={expense.id}><td>{formatDate(expense.date)}</td><td><button className="dashboard-text-link" type="button" onClick={() => onNavigate('jobs')}>{expense.project}</button></td><td>{expense.category.replaceAll('_', ' ')}</td><td>{expense.description}</td><td>{formatMoney(expense.amount, expense.currency)}</td></tr>)}</tbody></table></div> : <div className="panel-empty">No project expenses recorded in this period.</div>}</section>
    </>}
    {!loading && !error && data && view === 'chart-of-accounts' && <>
      <section className="workspace-panel finance-note"><strong>Account mapping is the next accounting step</strong><span>iQuote currently tracks invoice income, unpaid invoices, and project costs. A full chart of accounts needs configurable accounts and every financial transaction posting to them; balances below are operational totals, not a double-entry ledger.</span></section>
      <section className="workspace-panel"><div className="panel-heading"><div><h3>Accounts represented in current records</h3><p>Live balances are grouped by currency for the selected period.</p></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Account group</th><th>Source in iQuote</th><th>Balance</th><th>Currency</th></tr></thead><tbody>{currencies.flatMap((currency) => [
        { name: 'Customer payments received', source: 'Invoice payments, less refunds', amount: data.incomeByCurrency[currency] ?? 0 },
        { name: 'Accounts receivable', source: 'Unpaid and overdue invoices', amount: data.receivablesByCurrency[currency] ?? 0 },
        { name: 'Project expenses', source: 'Costs recorded on projects', amount: data.expensesByCurrency[currency] ?? 0 },
      ].map((account) => <tr key={`${currency}-${account.name}`}><td><strong>{account.name}</strong></td><td>{account.source}</td><td>{formatMoney(account.amount, currency)}</td><td>{currency}</td></tr>))}</tbody></table></div>{!currencies.length && <div className="panel-empty">Financial accounts appear here when your business records payments, invoices, or project expenses.</div>}</section>
      <section className="workspace-panel finance-next-steps"><h3>Useful additions for simple bookkeeping</h3><ul><li>Standalone expenses with categories, receipts, and recurring costs</li><li>Supplier bills and accounts payable</li><li>Bank and mobile-money reconciliation</li><li>Tax summaries for VAT and withholding tax</li><li>Cash-flow forecast and overdue invoice aging</li></ul></section>
    </>}
  </section>
}
