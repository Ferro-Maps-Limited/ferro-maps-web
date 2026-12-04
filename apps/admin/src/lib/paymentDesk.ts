import type { Timestamp } from 'firebase/firestore'

// Shapes and words for the Payments desk. Drivers pay Ferro; staff (or the
// bot) pay the operator from the bank card and record it here.

export interface FundingState {
  balancePence: number
  reservedPence: number
  spentTodayPence: number
  spentDay: string
  dailyCapPence: number
  paused: boolean
}

export interface StripeBalance {
  availablePence: number
  pendingPence: number
  livemode: boolean
  updatedAtMs: number
}

export interface MoneyRecordRow {
  id: string
  kind: 'topup' | 'balance'
  amountPence: number
  changePence: number | null
  note: string
  by: string
  status: string
  error: string
  createdAtMs: number
}

export type OrderStatus = 'open' | 'queued' | 'fulfilled' | 'failed' | 'already_paid' | 'expired' | 'unknown'

export interface Order {
  id: string
  uid: string
  status: OrderStatus
  plate: string
  zone: string
  address: string
  operator: string
  paymentUrl: string
  locationCode: string
  chargeType: string
  occurredOn: string
  authorityPence: number
  authorityChargedPence: number | null
  driverAmountPence: number
  authorityReference: string
  durationMinutes: number
  tariffBand: string
  extendsPaymentId: string
  stayEndsAtMs: number
  deadlineAtMs: number
  createdAtMs: number
  driverEmailedAtMs: number
  driverEmailCount: number
}

export interface Driver {
  name: string
  email: string
}

export const DEFAULT_ASSIGNEES = ['Bot', 'VA']

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })

/* 123456 -> "£1,234.56"; negative stays negative. */
export function money(pence: number): string {
  return gbp.format(pence / 100)
}

/* +£34.00 / -£12.50 / £0.00 */
export function signedMoney(pence: number): string {
  if (pence === 0) return money(0)
  return `${pence > 0 ? '+' : '-'}${money(Math.abs(pence))}`
}

/* "50", "50.5", "1,234.00" -> pence. Null when it isn't an amount. */
export function parsePounds(input: string, { allowZero = false } = {}): number | null {
  const cleaned = input.trim().replace(/^£/, '').replace(/,/g, '')
  const match = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(cleaned)
  if (!match) return null
  const pence = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  if (!Number.isSafeInteger(pence) || pence < (allowZero ? 0 : 1)) return null
  return pence
}

/* 30 -> "30 min", 120 -> "2 h", 90 -> "1 h 30 min". */
export function formatStay(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}

/* "1 Dec, 15:30" in London time. */
export function londonTime(ms: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(ms)).replace(' at ', ', ')
}

/* "15:30" in London time. */
export function londonClock(ms: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(ms))
}

export function londonDay(ms = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(ms))
}

export function millis(value: unknown): number {
  if (value && typeof value === 'object' && 'toMillis' in value) return (value as Timestamp).toMillis()
  return 0
}

export function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

export function whole(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

const STATUSES: OrderStatus[] = ['open', 'queued', 'fulfilled', 'failed', 'already_paid', 'expired']

export function orderFromData(id: string, data: Record<string, unknown>): Order {
  const status = STATUSES.includes(data.status as OrderStatus) ? (data.status as OrderStatus) : 'unknown'
  const charged = data.authorityChargedPence
  return {
    id,
    uid: text(data.uid),
    status,
    plate: text(data.plate),
    zone: text(data.zone, 'Car park'),
    address: text(data.address),
    operator: text(data.operator),
    paymentUrl: text(data.paymentUrl),
    locationCode: text(data.locationCode),
    chargeType: text(data.chargeType, 'parking'),
    occurredOn: text(data.occurredOn),
    authorityPence: whole(data.authorityPence),
    authorityChargedPence: typeof charged === 'number' && Number.isFinite(charged) ? charged : null,
    driverAmountPence: whole(data.driverAmountPence),
    authorityReference: text(data.authorityReference),
    durationMinutes: whole(data.durationMinutes),
    tariffBand: text(data.tariffBand),
    extendsPaymentId: text(data.extendsPaymentId),
    stayEndsAtMs: millis(data.stayEndsAt),
    deadlineAtMs: millis(data.deadlineAt),
    createdAtMs: millis(data.createdAt),
    driverEmailedAtMs: millis(data.driverEmailedAt),
    driverEmailCount: whole(data.driverEmailCount),
  }
}

export type OrderTab = 'todo' | 'paid' | 'refunded' | 'all'

export const ORDER_TABS: { id: OrderTab; label: string }[] = [
  { id: 'todo', label: 'To pay' },
  { id: 'paid', label: 'Paid' },
  { id: 'refunded', label: 'Refunded' },
  { id: 'all', label: 'All' },
]

export function inTab(order: Order, tab: OrderTab): boolean {
  if (tab === 'all') return true
  if (tab === 'todo') return order.status === 'open' || order.status === 'queued'
  if (tab === 'paid') return order.status === 'fulfilled'
  return order.status === 'failed' || order.status === 'already_paid' || order.status === 'expired'
}

/* Orders to pay come oldest first, so the longest wait is on top. Closed ones newest first. */
export function sortOrders(orders: Order[]): Order[] {
  const active = (o: Order) => o.status === 'open' || o.status === 'queued'
  return [...orders].sort((a, b) => {
    if (active(a) !== active(b)) return active(a) ? -1 : 1
    if (active(a)) {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1
      return a.createdAtMs - b.createdAtMs
    }
    return b.createdAtMs - a.createdAtMs
  })
}

/* The charges the server sends the Ferro Autopay receipt for (functions receiptKind). */
const RECEIPT_CHARGES = ['parking', 'congestion', 'airport']

/*
 * Email driver on a parking, Congestion Charge or airport order sends the Ferro Autopay receipt
 * (3 Dec 2026): marked PAYMENT RECEIVED while the order waits, PAID & CONFIRMED once it's paid.
 * Refunded orders get the refund card with why (4 Dec 2026); other charges get the plain note.
 */
export function emailsReceipt(order: Order): boolean {
  const stage = order.status === 'open' || order.status === 'queued' || order.status === 'fulfilled'
  return stage && RECEIPT_CHARGES.includes(order.chargeType)
}

export const STATUS_LOOK: Record<OrderStatus, { label: string; className: string }> = {
  open: { label: 'To pay', className: 'bg-surface-brand-subtle text-text-brand' },
  queued: { label: 'Waiting for funds', className: 'bg-amber-100 text-amber-800' },
  fulfilled: { label: 'Paid', className: 'bg-green-100 text-green-800' },
  failed: { label: 'Failed · refunded', className: 'bg-red-100 text-red-700' },
  already_paid: { label: 'Already paid · refunded', className: 'bg-surface-sunken text-text-secondary' },
  expired: { label: 'Expired · refunded', className: 'bg-surface-sunken text-text-secondary' },
  unknown: { label: 'Unknown', className: 'bg-surface-sunken text-text-secondary' },
}

/* The provider's name, or the site's host when the order has none. */
export function providerName(order: Order): string {
  if (order.operator) return order.operator
  try {
    return new URL(order.paymentUrl).hostname.replace(/^www\./, '')
  } catch {
    return 'Provider'
  }
}

/* Only https links open from the desk. */
export function safeLink(url: string): string | null {
  try {
    return new URL(url).protocol === 'https:' ? url : null
  } catch {
    return null
  }
}

/* Names for the Assigned list: trimmed, 1–40 characters, no repeats, at most 20. */
export function cleanAssignees(names: unknown): string[] {
  if (!Array.isArray(names)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of names) {
    if (typeof raw !== 'string') continue
    const name = raw.trim()
    if (!name || name.length > 40 || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    out.push(name)
    if (out.length === 20) break
  }
  return out
}

export interface AssigneeLook {
  dot: string
  stripe: string
  chip: string
}

// Each name gets its own colour. Written out in full so Tailwind keeps the
// classes. No greens, reds or ambers: those already mean paid, failed and waiting.
const ASSIGNEE_LOOKS: AssigneeLook[] = [
  { dot: 'bg-violet-500', stripe: 'border-l-violet-500', chip: 'bg-violet-100 text-violet-900' },
  { dot: 'bg-sky-500', stripe: 'border-l-sky-500', chip: 'bg-sky-100 text-sky-900' },
  { dot: 'bg-orange-500', stripe: 'border-l-orange-500', chip: 'bg-orange-100 text-orange-900' },
  { dot: 'bg-pink-500', stripe: 'border-l-pink-500', chip: 'bg-pink-100 text-pink-900' },
  { dot: 'bg-teal-500', stripe: 'border-l-teal-500', chip: 'bg-teal-100 text-teal-900' },
  { dot: 'bg-indigo-500', stripe: 'border-l-indigo-500', chip: 'bg-indigo-100 text-indigo-900' },
  { dot: 'bg-lime-500', stripe: 'border-l-lime-500', chip: 'bg-lime-100 text-lime-900' },
  { dot: 'bg-fuchsia-500', stripe: 'border-l-fuchsia-500', chip: 'bg-fuchsia-100 text-fuchsia-900' },
  { dot: 'bg-cyan-500', stripe: 'border-l-cyan-500', chip: 'bg-cyan-100 text-cyan-900' },
  { dot: 'bg-stone-500', stripe: 'border-l-stone-500', chip: 'bg-stone-200 text-stone-900' },
]

export const UNASSIGNED_LOOK: AssigneeLook = {
  dot: 'border border-dashed border-neutral-400 bg-white',
  stripe: 'border-l-neutral-200',
  chip: 'bg-surface-sunken text-text-secondary',
}

function nameSlot(name: string): number {
  let hash = 0
  for (const ch of name.toLowerCase()) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0
  return hash % ASSIGNEE_LOOKS.length
}

/* A colour per name: the name's own one, or the next free one when an earlier
   name has it, so the first ten names never share. A name keeps its colour
   when others are added or removed, unless it was sharing. */
export function assigneeColours(names: string[]): Map<string, AssigneeLook> {
  const taken = new Set<number>()
  const out = new Map<string, AssigneeLook>()
  for (const name of names) {
    let slot = nameSlot(name)
    for (let tries = 0; tries < ASSIGNEE_LOOKS.length && taken.has(slot); tries++) {
      slot = (slot + 1) % ASSIGNEE_LOOKS.length
    }
    taken.add(slot)
    out.set(name, ASSIGNEE_LOOKS[slot])
  }
  return out
}

export function assigneeLook(name: string | null, colours: Map<string, AssigneeLook>): AssigneeLook {
  if (!name) return UNASSIGNED_LOOK
  return colours.get(name) ?? ASSIGNEE_LOOKS[nameSlot(name)]
}
