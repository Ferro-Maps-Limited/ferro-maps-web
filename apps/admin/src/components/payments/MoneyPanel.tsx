import { useState, type ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { Card } from '@ferro-maps/ui'
import { londonClock, londonDay, money, parsePounds, type FundingState, type StripeBalance } from '../../lib/paymentDesk'

type Run = (id: string, work: () => Promise<void>, ok: string) => Promise<boolean>

interface MoneyPanelProps {
  funding: FundingState | null
  stripe: StripeBalance | null
  stripeError: string | null
  refreshingStripe: boolean
  onRefreshStripe: () => void
  /* Open orders: the money the bank holds back for them. */
  heldOrders: number
  busy: string | null
  run: Run
  onTopUp: (pence: number, note: string) => Promise<void>
  onSetBalance: (pence: number, note: string) => Promise<void>
}

const inputClass =
  'w-full rounded-button border border-border-strong bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ferro-primary sm:w-auto'
const primaryButton =
  'rounded-button bg-ferro-primary px-4 py-2 text-sm font-semibold text-white hover:bg-action-primary-hover disabled:opacity-40'
const quietButton =
  'rounded-button border border-border-default px-3 py-1.5 text-sm font-semibold text-text-secondary hover:bg-action-ghost-hover disabled:opacity-40'

function Figure({ label, value, hint }: { label: string; value: string; hint?: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-text-primary">{value}</p>
      {hint && <p className="mt-1 text-xs text-text-tertiary">{hint}</p>}
    </div>
  )
}

/* Amount and note, then one button. Used for Top up and Set balance. */
function AmountForm({
  id, label, amountLabel, button, allowZero, busy, run, ok, onSubmit, onCancel, start = '',
}: {
  id: string
  label: string
  amountLabel: string
  button: string
  allowZero: boolean
  busy: string | null
  run: Run
  ok: string
  onSubmit: (pence: number, note: string) => Promise<void>
  onCancel: () => void
  start?: string
}) {
  const [amount, setAmount] = useState(start)
  const [note, setNote] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  return (
    <form
      className="mt-4 rounded-button border border-border-subtle bg-surface-raised p-3"
      onSubmit={(event) => {
        event.preventDefault()
        const pence = parsePounds(amount, { allowZero })
        if (pence === null) {
          setProblem(allowZero ? 'Enter an amount like 1234.56, or 0.' : 'Enter an amount like 50 or 50.00.')
          return
        }
        setProblem(null)
        void run(id, () => onSubmit(pence, note), ok).then((done) => {
          if (done) onCancel()
        })
      }}
    >
      <p className="text-sm font-semibold text-text-primary">{label}</p>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-text-tertiary">£</span>
          <input
            aria-label={amountLabel}
            inputMode="decimal"
            autoFocus
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="0.00"
            className={`${inputClass} pl-7 tabular-nums`}
          />
        </div>
        <input
          aria-label="Note"
          value={note}
          maxLength={200}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Note (optional)"
          className={`${inputClass} sm:flex-1`}
        />
        <div className="flex gap-2">
          <button type="submit" disabled={busy === id} className={primaryButton}>
            {busy === id ? 'Saving…' : button}
          </button>
          <button type="button" onClick={onCancel} className={quietButton}>
            Cancel
          </button>
        </div>
      </div>
      {problem && <p className="mt-2 text-sm text-status-danger">{problem}</p>}
    </form>
  )
}

export default function MoneyPanel(props: MoneyPanelProps) {
  const { funding, stripe, busy, run } = props
  const [open, setOpen] = useState<'topup' | 'balance' | null>(null)

  const today = londonDay()
  const spentToday = funding && funding.spentDay === today ? funding.spentTodayPence : 0
  const cash = funding ? Math.max(funding.balancePence - funding.reservedPence, 0) : 0
  const capRoom = funding ? Math.max(funding.dailyCapPence - spentToday, 0) : 0
  const stripeTotal = stripe ? stripe.availablePence + stripe.pendingPence : 0

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="!p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-text-primary">Bank</h2>
          <div className="flex gap-2">
            <button type="button" className={quietButton} onClick={() => setOpen(open === 'balance' ? null : 'balance')}>
              Set balance
            </button>
            <button type="button" className={quietButton} onClick={() => setOpen(open === 'topup' ? null : 'topup')}>
              Top up
            </button>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <Figure label="Bank balance" value={funding ? money(funding.balancePence) : '—'} hint="What the payment card holds" />
          <Figure
            label="Available bank"
            value={funding ? money(cash) : '—'}
            hint={
              funding
                ? `${money(funding.reservedPence)} held for ${props.heldOrders} ${props.heldOrders === 1 ? 'order' : 'orders'} to pay`
                : undefined
            }
          />
        </div>
        {funding && (
          <p className="mt-3 text-xs text-text-tertiary">
            Today's limit {money(funding.dailyCapPence)}, {money(spentToday)} spent.
            {capRoom < cash && ` The limit leaves ${money(capRoom)} for new orders today.`}
          </p>
        )}
        {open === 'balance' && (
          <AmountForm
            id="balance"
            label="Set the bank balance to what the bank shows"
            amountLabel="Bank balance in pounds"
            button="Save balance"
            allowZero
            busy={busy}
            run={run}
            ok="Bank balance saved."
            start={funding ? (funding.balancePence / 100).toFixed(2) : ''}
            onSubmit={props.onSetBalance}
            onCancel={() => setOpen(null)}
          />
        )}
        {open === 'topup' && (
          <AmountForm
            id="topup"
            label="Record money added to the payment card"
            amountLabel="Top-up amount in pounds"
            button="Record top-up"
            allowZero={false}
            busy={busy}
            run={run}
            ok="Top-up recorded."
            onSubmit={props.onTopUp}
            onCancel={() => setOpen(null)}
          />
        )}
      </Card>

      <Card className="!p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-text-primary">Stripe</h2>
            {stripe && (
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                  stripe.livemode ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {stripe.livemode ? 'Live' : 'Test mode'}
              </span>
            )}
          </div>
          <button
            type="button"
            className={`${quietButton} inline-flex items-center gap-1.5`}
            disabled={props.refreshingStripe}
            onClick={props.onRefreshStripe}
          >
            <RefreshCw size={14} className={props.refreshingStripe ? 'animate-spin' : ''} aria-hidden />
            Refresh
          </button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <Figure label="Stripe balance" value={stripe ? money(stripeTotal) : '—'} hint="Available and on the way" />
          <Figure
            label="Available Stripe"
            value={stripe ? money(stripe.availablePence) : '—'}
            hint={stripe ? `${money(stripe.pendingPence)} on the way from card payments` : undefined}
          />
        </div>
        <p className="mt-3 text-xs text-text-tertiary">
          Ferro's Stripe account.{' '}
          {stripe ? `Updated ${londonClock(stripe.updatedAtMs)}.` : props.refreshingStripe ? 'Reading…' : 'Not read yet.'}
        </p>
        {props.stripeError && <p className="mt-2 text-sm text-status-danger">{props.stripeError}</p>}
      </Card>
    </div>
  )
}
