import { useEffect, useState, type ReactNode } from 'react'
import { Check, Copy, ExternalLink, Mail } from 'lucide-react'
import {
  STATUS_LOOK,
  emailsReceipt,
  formatStay,
  londonClock,
  londonTime,
  money,
  parsePounds,
  providerName,
  safeLink,
  type AssigneeLook,
  type Driver,
  type Order,
} from '../../lib/paymentDesk'

type Run = (id: string, work: () => Promise<void>, ok: string) => Promise<boolean>

interface OrderCardProps {
  order: Order
  driver: Driver | null | undefined
  assignee: string | null
  assignees: string[]
  look: AssigneeLook
  busy: string | null
  run: Run
  onAssign: (assignee: string | null) => Promise<void>
  onEmail: () => Promise<void>
  onFulfil: (reference: string, chargedPence: number) => Promise<void>
  onRefund: (action: 'fail' | 'already_paid') => Promise<void>
}

const inputClass =
  'rounded-button border border-border-strong bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ferro-primary'
const quietButton =
  'inline-flex items-center justify-center gap-1.5 rounded-button border border-border-default px-3 py-2 text-sm font-semibold text-text-secondary hover:bg-action-ghost-hover disabled:opacity-40'

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <button
      type="button"
      aria-label={`Copy ${label}`}
      title={`Copy ${label}`}
      className="ml-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-text-tertiary hover:bg-action-ghost-hover hover:text-text-primary"
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => setCopied(true), () => undefined)
      }}
    >
      {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
    </button>
  )
}

function Line({ label, children, copy }: { label: string; children: ReactNode; copy?: string }) {
  return (
    <div className="flex min-w-0 items-start gap-2 text-sm">
      <span className="w-28 shrink-0 text-text-tertiary">{label}</span>
      <span className="flex min-w-0 items-start font-medium text-text-primary">
        <span className="min-w-0 break-words">{children}</span>
        {copy && <CopyButton value={copy} label={label.toLowerCase()} />}
      </span>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <p className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">{title}</p>
      {children}
    </div>
  )
}

/* A refund can't be undone: the first press arms the button, the second does it. */
function RefundButton({ label, disabled, onConfirm }: { label: string; disabled: boolean; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(timer)
  }, [armed])
  return (
    <button
      type="button"
      disabled={disabled}
      className={
        armed
          ? 'rounded-button bg-status-danger px-3 py-2 text-sm font-semibold text-white disabled:opacity-40'
          : quietButton
      }
      onClick={() => {
        if (armed) {
          setArmed(false)
          onConfirm()
        } else {
          setArmed(true)
        }
      }}
    >
      {armed ? 'Refund the driver?' : label}
    </button>
  )
}

export default function OrderCard(props: OrderCardProps) {
  const { order, driver, busy } = props
  const [reference, setReference] = useState('')
  const [paid, setPaid] = useState((order.authorityPence / 100).toFixed(2))
  const [problem, setProblem] = useState<string | null>(null)
  const look = STATUS_LOOK[order.status]
  const link = safeLink(order.paymentUrl)
  const provider = providerName(order)
  const working = busy === order.id
  const emailing = busy === `email:${order.id}`
  const receipt = emailsReceipt(order)
  const active = order.status === 'open' || order.status === 'queued'
  const options = props.assignee && !props.assignees.includes(props.assignee)
    ? [...props.assignees, props.assignee]
    : props.assignees

  return (
    <article className={`rounded-card border border-l-[6px] border-border-default bg-white shadow-sm ${props.look.stripe}`}>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border-subtle px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${look.className}`}>{look.label}</span>
            <h3 className="truncate text-base font-bold text-text-primary">{order.zone}</h3>
          </div>
          <p className="mt-1 text-xs text-text-tertiary">
            {order.chargeType === 'parking' ? 'Parking' : order.chargeType}
            {order.createdAtMs > 0 && ` · ordered ${londonTime(order.createdAtMs)}`}
            {order.deadlineAtMs > 0 && ` · pay by ${londonTime(order.deadlineAtMs - 60_000)}`}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-text-tertiary">
          Assigned
          <span aria-hidden className={`h-3 w-3 shrink-0 rounded-full ${props.look.dot}`} />
          <select
            value={props.assignee ?? ''}
            disabled={busy === `assign:${order.id}`}
            onChange={(event) => {
              const next = event.target.value || null
              void props.run(`assign:${order.id}`, () => props.onAssign(next), next ? `Assigned to ${next}.` : 'Unassigned.')
            }}
            className={`rounded-button border border-border-strong px-3 py-1.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-ferro-primary ${props.look.chip}`}
          >
            <option value="">Unassigned</option>
            {options.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </header>

      <div className="grid gap-5 px-5 py-4 md:grid-cols-3">
        <Section title="Driver">
          <Line label="Name">{driver === undefined ? '…' : driver?.name || '—'}</Line>
          <Line label="Email" copy={driver?.email || undefined}>
            {driver === undefined ? '…' : driver?.email || 'Sign-in email only'}
          </Line>
          <Line label="Plate" copy={order.plate || undefined}>
            {order.plate || <span className="text-status-danger">Missing</span>}
          </Line>
        </Section>

        <Section title="Car park">
          <Line label="Location no." copy={order.locationCode || undefined}>
            {order.locationCode || '—'}
          </Line>
          <Line label="Address" copy={order.address || undefined}>
            {order.address || '—'}
          </Line>
          {(order.durationMinutes > 0 || order.stayEndsAtMs > 0) && (
            <Line label="Stay">
              {[
                order.durationMinutes > 0 && formatStay(order.durationMinutes),
                order.stayEndsAtMs > 0 && `until ${londonClock(order.stayEndsAtMs)}`,
              ]
                .filter(Boolean)
                .join(', ')}
            </Line>
          )}
          {order.tariffBand && <Line label="Band to buy">{order.tariffBand}</Line>}
          {order.extendsPaymentId && <Line label="Adds time">To the stay already bought</Line>}
        </Section>

        <Section title="Payment provider">
          {link ? (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className={active
                ? 'inline-flex w-fit items-center gap-1.5 rounded-button bg-ferro-primary px-3 py-2 text-sm font-semibold text-white hover:bg-action-primary-hover'
                : 'inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-text-brand hover:underline'}
            >
              Pay on {provider}
              <ExternalLink size={14} aria-hidden />
            </a>
          ) : (
            <Line label="Provider">{provider}</Line>
          )}
          <Line label={order.status === 'fulfilled' ? 'Paid to provider' : 'To provider'}>
            <span className="tabular-nums">
              {money(order.status === 'fulfilled' && order.authorityChargedPence !== null
                ? order.authorityChargedPence
                : order.authorityPence)}
            </span>
          </Line>
          <Line label="Driver paid">
            <span className="tabular-nums">{money(order.driverAmountPence)}</span>
          </Line>
          {order.authorityReference && (
            <Line label="Reference" copy={order.authorityReference}>
              {order.authorityReference}
            </Line>
          )}
        </Section>
      </div>

      <footer className="flex flex-col gap-3 border-t border-border-subtle bg-surface-raised px-5 py-4 lg:flex-row lg:items-end lg:justify-between">
        {order.status === 'open' ? (
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
            onSubmit={(event) => {
              event.preventDefault()
              const ref = reference.trim()
              const pence = parsePounds(paid)
              if (!ref) return setProblem("Enter the provider's reference.")
              if (pence === null) return setProblem('Enter the amount paid, like 4.50.')
              if (pence > order.authorityPence) {
                return setProblem(`The amount paid can't be more than ${money(order.authorityPence)}.`)
              }
              setProblem(null)
              void props.run(order.id, () => props.onFulfil(ref, pence), 'Marked paid. The driver gets the email.')
            }}
          >
            <label className="flex flex-col gap-1 text-xs font-semibold text-text-tertiary">
              Provider reference
              <input
                value={reference}
                maxLength={64}
                onChange={(event) => setReference(event.target.value)}
                placeholder="e.g. RG-12345678"
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-text-tertiary">
              Amount paid to provider
              <span className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-text-tertiary">£</span>
                <input
                  value={paid}
                  inputMode="decimal"
                  onChange={(event) => setPaid(event.target.value)}
                  className={`${inputClass} w-32 pl-7 tabular-nums`}
                />
              </span>
            </label>
            <button
              type="submit"
              disabled={working}
              className="rounded-button bg-status-success px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
            >
              Mark paid
            </button>
          </form>
        ) : order.status === 'queued' ? (
          <p className="text-sm text-text-secondary">Waiting for the bank to have enough. It opens after a top-up.</p>
        ) : (
          <span />
        )}

        <div className="flex flex-wrap items-center gap-2">
          {active && (
            <>
              <RefundButton label="Failed" disabled={working} onConfirm={() =>
                void props.run(order.id, () => props.onRefund('fail'), 'Marked failed. The driver is refunded.')} />
              <RefundButton label="Already paid" disabled={working} onConfirm={() =>
                void props.run(order.id, () => props.onRefund('already_paid'), 'Marked already paid. The driver is refunded.')} />
            </>
          )}
          <button
            type="button"
            disabled={emailing || !order.uid || order.status === 'unknown'}
            className={quietButton}
            title={receipt ?
              (active ? 'Sends the driver the Ferro Autopay receipt, marked payment received' :
                'Sends the driver the Ferro Autopay receipt again') :
              'Emails the driver where this order is'}
            onClick={() => void props.run(`email:${order.id}`, props.onEmail,
              receipt ? 'Receipt sent to the driver.' : 'Email sent to the driver.')}
          >
            <Mail size={14} aria-hidden />
            {emailing ? 'Sending…' : receipt ? 'Email receipt' : 'Email driver'}
          </button>
          {order.driverEmailedAtMs > 0 && (
            <span className="text-xs text-text-tertiary">Emailed {londonTime(order.driverEmailedAtMs)}</span>
          )}
        </div>
      </footer>
      {problem && <p className="px-5 pb-4 text-sm text-status-danger">{problem}</p>}
    </article>
  )
}
