import { useEffect, useState } from 'react'
import { collection, limit, onSnapshot, orderBy, query, Timestamp } from 'firebase/firestore'
import { Mail } from 'lucide-react'
import { auth, db } from '../lib/firebase'
import AppShell from '../components/AppShell'
import { toSafeDate } from '../lib/utils'
import { NEWSLETTER_ISSUES, requestNewsletter, type NewsletterMode, type NewsletterResult } from '../lib/newsletter'

type HistoryRow = {
  id: string
  issueId: string
  mode: NewsletterMode
  to?: string
  status: string
  error?: string
  result?: NewsletterResult
  createdAt: Timestamp | null
}

const MODE_LABEL: Record<NewsletterMode, string> = {
  'dry-run': 'Check',
  test: 'Test email',
  send: 'Sent to subscribers',
}

function outcomeText(row: HistoryRow): string {
  if (row.status === 'pending' || row.status === 'running') return 'Working…'
  if (row.status === 'failed') return row.error ?? 'Failed'
  const r = row.result
  if (!r) return 'Done'
  if (row.mode === 'dry-run') return `${r.recipients ?? 0} subscribers`
  if (row.mode === 'test') return `Sent to ${row.to ?? ''}`
  const parts = [`${r.sent ?? 0} sent`]
  if (r.alreadySent) parts.push(`${r.alreadySent} already had it`)
  if (r.failed) parts.push(`${r.failed} failed`)
  return parts.join(', ')
}

const card = 'bg-white rounded-card border border-gray-200 shadow-md p-5'
const primary = 'rounded-button bg-ferro-primary px-4 py-2 text-sm font-semibold text-white hover:bg-action-primary-hover disabled:opacity-40'
const secondary = 'rounded-button border border-gray-300 px-4 py-2 text-sm font-semibold text-text-primary hover:bg-neutral-50 disabled:opacity-40'

export default function Newsletter() {
  const [issueId, setIssueId] = useState<string>(NEWSLETTER_ISSUES[0].id)
  const [testTo, setTestTo] = useState(auth.currentUser?.email ?? '')
  const [busy, setBusy] = useState<NewsletterMode | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [check, setCheck] = useState<NewsletterResult | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [history, setHistory] = useState<HistoryRow[]>([])

  useEffect(() => {
    const q = query(collection(db, 'newsletterSendRequests'), orderBy('createdAt', 'desc'), limit(15))
    return onSnapshot(q, (snap) => {
      setHistory(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HistoryRow, 'id'>) })))
    })
  }, [])

  // A new issue needs a fresh check before it can be sent.
  function chooseIssue(id: string) {
    setIssueId(id)
    setCheck(null)
    setConfirming(false)
    setNotice(null)
  }

  async function run(mode: NewsletterMode) {
    setBusy(mode)
    setError(null)
    setNotice(null)
    try {
      const result = await requestNewsletter(issueId, mode, mode === 'test' ? testTo : undefined)
      if (mode === 'dry-run') setCheck(result)
      if (mode === 'test') setNotice(`Test email sent to ${testTo.trim()}. Check that inbox.`)
      if (mode === 'send') {
        setNotice(`Done: ${result.sent ?? 0} sent${result.alreadySent ? `, ${result.alreadySent} already had it` : ''}${result.failed ? `, ${result.failed} failed (send again to retry them)` : ''}.`)
        setConfirming(false)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setBusy(null)
    }
  }

  const count = check?.recipients ?? 0

  return (
    <AppShell title="Newsletter">
      <div className="flex flex-col gap-6 max-w-4xl">
        <div className="flex items-center gap-2">
          <Mail size={20} className="text-ferro-signal" />
          <p className="text-sm text-text-secondary">
            Emails go only to people who said yes, on the website or in the app. Each email has its own unsubscribe link.
          </p>
        </div>

        <div className={card}>
          <label className="block text-xs font-medium text-text-secondary uppercase tracking-wide mb-2" htmlFor="issue">Issue</label>
          <select
            id="issue"
            value={issueId}
            onChange={(e) => chooseIssue(e.target.value)}
            className="w-full max-w-md px-3 py-2 text-sm rounded-button border border-gray-300 bg-white"
          >
            {NEWSLETTER_ISSUES.map((issue) => (
              <option key={issue.id} value={issue.id}>{issue.subject}</option>
            ))}
          </select>
        </div>

        <div className={card}>
          <h2 className="text-base font-semibold text-text-primary">1. Check</h2>
          <p className="text-sm text-text-secondary mt-1 mb-4">Shows how many people will get it and what it looks like. Nothing is sent.</p>
          <button className={primary} disabled={busy !== null} onClick={() => run('dry-run')}>
            {busy === 'dry-run' ? 'Checking…' : 'Check'}
          </button>
          {check && (
            <div className="mt-4">
              <p className="text-sm font-medium text-text-primary">
                {count} {count === 1 ? 'subscriber' : 'subscribers'} will get “{check.subject}”.
              </p>
              {check.preview?.html && (
                <iframe
                  title="Newsletter preview"
                  sandbox=""
                  srcDoc={check.preview.html}
                  className="mt-3 w-full h-[640px] rounded-card border border-gray-200 bg-white"
                />
              )}
            </div>
          )}
        </div>

        <div className={card}>
          <h2 className="text-base font-semibold text-text-primary">2. Send a test</h2>
          <p className="text-sm text-text-secondary mt-1 mb-4">One copy to one address, so you can see it in a real inbox.</p>
          <div className="flex flex-wrap gap-2">
            <input
              type="email"
              value={testTo}
              onChange={(e) => setTestTo(e.target.value)}
              placeholder="you@ferromaps.com"
              className="flex-1 min-w-[220px] max-w-md px-3 py-2 text-sm rounded-button border border-gray-300 bg-white"
            />
            <button className={secondary} disabled={busy !== null || !testTo.includes('@')} onClick={() => run('test')}>
              {busy === 'test' ? 'Sending…' : 'Send test'}
            </button>
          </div>
        </div>

        <div className={card}>
          <h2 className="text-base font-semibold text-text-primary">3. Send to subscribers</h2>
          <p className="text-sm text-text-secondary mt-1 mb-4">
            {check ? 'This cannot be undone. Anyone who already got this issue is skipped.' : 'Run the check first.'}
          </p>
          {!confirming ? (
            <button className={primary} disabled={busy !== null || !check || count === 0} onClick={() => setConfirming(true)}>
              Send to {count} {count === 1 ? 'subscriber' : 'subscribers'}
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-text-primary">Send “{check?.subject}” to {count} now?</span>
              <button className="rounded-button bg-status-success px-4 py-2 text-sm font-semibold text-white disabled:opacity-40" disabled={busy !== null} onClick={() => run('send')}>
                {busy === 'send' ? 'Sending…' : 'Yes, send'}
              </button>
              <button className={secondary} disabled={busy !== null} onClick={() => setConfirming(false)}>Cancel</button>
            </div>
          )}
        </div>

        {(notice || error) && (
          <p className={`text-sm font-medium ${error ? 'text-red-600' : 'text-status-success'}`} role="status">{error ?? notice}</p>
        )}

        <div className="bg-white rounded-card border border-gray-200 shadow-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-neutral-50">
                  <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary uppercase tracking-wide">When</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary uppercase tracking-wide">What</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary uppercase tracking-wide">Issue</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-text-secondary uppercase tracking-wide">Result</th>
                </tr>
              </thead>
              <tbody>
                {history.length === 0 ? (
                  <tr><td colSpan={4} className="py-10 text-center text-text-secondary">Nothing yet</td></tr>
                ) : history.map((row) => (
                  <tr key={row.id} className="border-b border-gray-200 last:border-0">
                    <td className="px-4 py-3 text-text-secondary whitespace-nowrap">{toSafeDate(row.createdAt)?.toLocaleString() ?? '…'}</td>
                    <td className="px-4 py-3 text-text-primary">{MODE_LABEL[row.mode] ?? row.mode}</td>
                    <td className="px-4 py-3 text-text-secondary">{row.issueId}</td>
                    <td className={`px-4 py-3 ${row.status === 'failed' ? 'text-red-600' : 'text-text-secondary'}`}>{outcomeText(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
  )
}
