import { useEffect, useMemo, useRef, useState } from 'react'
import { collection, doc, getDoc, limit, onSnapshot, orderBy, query } from 'firebase/firestore'
import AppShell from '../components/AppShell'
import MoneyPanel from '../components/payments/MoneyPanel'
import FerroFeeSwitch from '../components/payments/FerroFeeSwitch'
import MoneyRecord from '../components/payments/MoneyRecord'
import OrderCard from '../components/payments/OrderCard'
import AssigneeEditor from '../components/payments/AssigneeEditor'
import AssigneeFilter from '../components/payments/AssigneeFilter'
import { db } from '../lib/firebase'
import {
  assignOrder,
  requestDriverEmail,
  requestStripeBalance,
  saveAssignees,
  submitAuthorityAction,
  submitBankBalance,
  submitFundingTopUp,
} from '../lib/paymentActions'
import {
  DEFAULT_ASSIGNEES,
  ORDER_TABS,
  assigneeColours,
  assigneeLook,
  cleanAssignees,
  inTab,
  millis,
  orderFromData,
  sortOrders,
  text,
  whole,
  type Driver,
  type FundingState,
  type MoneyRecordRow,
  type Order,
  type OrderTab,
  type StripeBalance,
} from '../lib/paymentDesk'

/* A Stripe figure older than this is read again when the page opens. */
const STRIPE_STALE_MS = 2 * 60 * 1000

function recordRow(id: string, kind: MoneyRecordRow['kind'], data: Record<string, unknown>): MoneyRecordRow {
  const change = data.changePence
  return {
    id,
    kind,
    amountPence: whole(kind === 'topup' ? data.amountPence : data.balancePence),
    changePence: typeof change === 'number' ? change : null,
    note: text(data.note),
    by: text(data.requestedByEmail),
    status: text(data.status),
    error: text(data.error),
    createdAtMs: millis(data.createdAt),
  }
}

export default function Payments() {
  const [funding, setFunding] = useState<FundingState | null>(null)
  const [stripe, setStripe] = useState<StripeBalance | null>(null)
  const [stripeError, setStripeError] = useState<string | null>(null)
  const [refreshingStripe, setRefreshingStripe] = useState(false)
  const [orders, setOrders] = useState<Order[]>([])
  const [assignments, setAssignments] = useState<Record<string, string | null>>({})
  const [assignees, setAssignees] = useState<string[]>(DEFAULT_ASSIGNEES)
  const [topUps, setTopUps] = useState<MoneyRecordRow[]>([])
  const [balanceSets, setBalanceSets] = useState<MoneyRecordRow[]>([])
  const [drivers, setDrivers] = useState<Record<string, Driver | null>>({})
  const [tab, setTab] = useState<OrderTab>('todo')
  // Whose orders to show: everyone (undefined), nobody's yet (null) or one name.
  const [who, setWho] = useState<string | null | undefined>(undefined)
  const [editingNames, setEditingNames] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const askedStripe = useRef(false)
  const askedDrivers = useRef(new Set<string>())

  async function refreshStripe() {
    setRefreshingStripe(true)
    setStripeError(null)
    try {
      await requestStripeBalance()
    } catch (err) {
      setStripeError(err instanceof Error ? err.message : "We couldn't read the Stripe balance.")
    } finally {
      setRefreshingStripe(false)
    }
  }

  useEffect(() => {
    const unsubs = [
      onSnapshot(doc(db, 'funding', 'state'), (snap) => {
        const data = snap.data()
        setFunding(data ? {
          balancePence: whole(data.balancePence),
          reservedPence: whole(data.reservedPence),
          spentTodayPence: whole(data.spentTodayPence),
          spentDay: text(data.spentDay, '—'),
          dailyCapPence: whole(data.dailyCapPence) || 200_000,
          paused: data.paused === true,
        } : null)
      }),
      onSnapshot(doc(db, 'funding', 'stripe'), (snap) => {
        const data = snap.data()
        const next = data ? {
          availablePence: whole(data.availablePence),
          pendingPence: whole(data.pendingPence),
          livemode: data.livemode === true,
          updatedAtMs: millis(data.updatedAt),
        } : null
        setStripe(next)
        // Read Stripe once when the page opens, unless the last read is recent.
        if (!askedStripe.current && (!next || Date.now() - next.updatedAtMs > STRIPE_STALE_MS)) {
          askedStripe.current = true
          void refreshStripe()
        }
      }),
      onSnapshot(query(collection(db, 'authorityPayments'), orderBy('createdAt', 'desc'), limit(100)), (snap) => {
        setOrders(snap.docs.map((item) => orderFromData(item.id, item.data())))
      }),
      onSnapshot(query(collection(db, 'paymentDeskAssignments'), limit(500)), (snap) => {
        const next: Record<string, string | null> = {}
        for (const item of snap.docs) {
          const assignee = item.get('assignee')
          next[item.id] = typeof assignee === 'string' && assignee ? assignee : null
        }
        setAssignments(next)
      }),
      onSnapshot(doc(db, 'paymentDesk', 'assignees'), (snap) => {
        setAssignees(snap.exists() ? cleanAssignees(snap.get('names')) : DEFAULT_ASSIGNEES)
      }),
      onSnapshot(query(collection(db, 'fundingTopUpRequests'), orderBy('createdAt', 'desc'), limit(30)), (snap) => {
        setTopUps(snap.docs.map((item) => recordRow(item.id, 'topup', item.data())))
      }),
      onSnapshot(query(collection(db, 'fundingBalanceRequests'), orderBy('createdAt', 'desc'), limit(30)), (snap) => {
        setBalanceSets(snap.docs.map((item) => recordRow(item.id, 'balance', item.data())))
      }),
    ]
    return () => unsubs.forEach((unsub) => unsub())
  }, [])

  // Each driver's name and email, read once per page.
  useEffect(() => {
    for (const uid of new Set(orders.map((order) => order.uid).filter(Boolean))) {
      if (askedDrivers.current.has(uid)) continue
      askedDrivers.current.add(uid)
      getDoc(doc(db, 'users', uid)).then(
        (snap) => setDrivers((prev) => ({
          ...prev,
          [uid]: snap.exists() ? { name: text(snap.get('name')), email: text(snap.get('email')) } : null,
        })),
        () => setDrivers((prev) => ({ ...prev, [uid]: null })),
      )
    }
  }, [orders])

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(null), 4000)
    return () => clearTimeout(timer)
  }, [message])

  async function run(id: string, work: () => Promise<void>, ok: string): Promise<boolean> {
    setBusy(id)
    setError(null)
    setMessage(null)
    try {
      await work()
      setMessage(ok)
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The request failed.')
      return false
    } finally {
      setBusy(null)
    }
  }

  const sorted = useMemo(() => sortOrders(orders), [orders])
  const colours = useMemo(() => assigneeColours(assignees), [assignees])
  const inThisTab = sorted.filter((order) => inTab(order, tab))
  const assignedTo = (order: Order) => assignments[order.id] ?? null
  // Names no longer on the list still show while orders carry them.
  const people = [...new Set([...assignees, ...inThisTab.map(assignedTo).filter((name): name is string => !!name)])]
  // A name that has no orders in this tab drops back to everyone.
  const showing = typeof who === 'string' && !people.includes(who) ? undefined : who
  const shown = showing === undefined ? inThisTab : inThisTab.filter((order) => assignedTo(order) === showing)
  const openCount = orders.filter((order) => order.status === 'open').length
  const record = useMemo(
    () => [...topUps, ...balanceSets].sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 30),
    [topUps, balanceSets],
  )

  return (
    <AppShell title="Payments">
      <div className="mx-auto flex max-w-6xl flex-col gap-5 p-4 md:p-6">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Payments desk</h1>
          <p className="mt-1 text-sm text-text-tertiary">
            Drivers pay Ferro. Pay each order on the provider's site with the bank card, then mark it paid here.
          </p>
        </div>

        {funding?.paused && (
          <div className="rounded-card border border-status-danger/30 bg-status-danger/10 px-4 py-3 text-sm text-text-primary">
            New parking payments are paused: the bank doesn't cover the next order. Top up or set the balance, and
            waiting orders open oldest first.
          </div>
        )}
        <div aria-live="polite">
          {message && <p className="text-sm font-semibold text-status-success">{message}</p>}
          {error && <p className="text-sm font-semibold text-status-danger">{error}</p>}
        </div>

        <MoneyPanel
          funding={funding}
          stripe={stripe}
          stripeError={stripeError}
          refreshingStripe={refreshingStripe}
          onRefreshStripe={() => void refreshStripe()}
          heldOrders={openCount}
          busy={busy}
          run={run}
          onTopUp={submitFundingTopUp}
          onSetBalance={submitBankBalance}
        />

        <FerroFeeSwitch />

        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-bold text-text-primary">Orders</h2>
              <div role="tablist" aria-label="Orders" className="flex flex-wrap gap-1 rounded-button bg-surface-sunken p-1">
                {ORDER_TABS.map((item) => {
                  const count = orders.filter((order) => inTab(order, item.id)).length
                  const selected = tab === item.id
                  return (
                    <button
                      key={item.id}
                      role="tab"
                      type="button"
                      aria-selected={selected}
                      onClick={() => setTab(item.id)}
                      className={`whitespace-nowrap rounded-button px-3 py-1.5 text-sm font-semibold ${
                        selected ? 'bg-white text-text-primary shadow-sm' : 'text-text-tertiary hover:text-text-primary'
                      }`}
                    >
                      {item.label}
                      <span className="ml-1.5 tabular-nums text-text-tertiary">{count}</span>
                    </button>
                  )
                })}
              </div>
            </div>
            {!editingNames && (
              <button
                type="button"
                onClick={() => setEditingNames(true)}
                className="text-sm font-semibold text-text-brand hover:underline"
              >
                Edit who can be assigned
              </button>
            )}
          </div>

          <AssigneeFilter
            people={people}
            colours={colours}
            counts={(name) => inThisTab.filter((order) => assignedTo(order) === name).length}
            total={inThisTab.length}
            showing={showing}
            onShow={setWho}
          />

          {editingNames && (
            <AssigneeEditor
              names={assignees}
              busy={busy}
              run={run}
              onSave={saveAssignees}
              onClose={() => setEditingNames(false)}
            />
          )}

          {shown.length === 0 ? (
            <p className="rounded-card border border-dashed border-border-default px-4 py-8 text-center text-sm text-text-tertiary">
              {showing !== undefined && inThisTab.length > 0
                ? showing === null ? 'No unassigned orders here.' : `No orders here for ${showing}.`
                : tab === 'todo' ? 'No orders to pay.' : 'No orders here yet.'}
            </p>
          ) : (
            shown.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                driver={order.uid ? drivers[order.uid] : null}
                assignee={assignedTo(order)}
                assignees={assignees}
                look={assigneeLook(assignedTo(order), colours)}
                busy={busy}
                run={run}
                onAssign={(assignee) => assignOrder(order.id, assignee)}
                onEmail={() => requestDriverEmail(order.id)}
                onFulfil={(reference, chargedPence) =>
                  submitAuthorityAction({
                    paymentIntentId: order.id,
                    action: 'fulfill',
                    authorityReference: reference,
                    authorityChargedPence: chargedPence,
                  })}
                onRefund={(action) => submitAuthorityAction({ paymentIntentId: order.id, action })}
              />
            ))
          )}
          {orders.length === 100 && <p className="text-xs text-text-tertiary">Showing the latest 100 orders.</p>}
        </section>

        <MoneyRecord rows={record} />
      </div>
    </AppShell>
  )
}
