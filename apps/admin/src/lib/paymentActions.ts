import { addDoc, collection, doc, onSnapshot, serverTimestamp, setDoc, type DocumentReference } from 'firebase/firestore'
import { auth, db } from './firebase'

const TIMEOUT_MS = 20_000

function waitForRequest(ref: DocumentReference): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      unsubscribe()
      reject(new Error('Timed out waiting for the payments desk.'))
    }, TIMEOUT_MS)
    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        const data = snap.data()
        if (!data || data.status === 'pending') return
        clearTimeout(timeout)
        unsubscribe()
        if (data.status === 'done') resolve()
        else reject(new Error(typeof data.error === 'string' ? data.error : 'The request was refused.'))
      },
      (err) => {
        clearTimeout(timeout)
        unsubscribe()
        reject(err)
      },
    )
  })
}

// Who asked, for the money record: the signed-in admin's uid and email.
function requester(action: string): { requestedBy: string; requestedByEmail?: string } {
  const user = auth.currentUser
  if (!user?.uid) throw new Error(`Sign in again before ${action}.`)
  return user.email ? { requestedBy: user.uid, requestedByEmail: user.email } : { requestedBy: user.uid }
}

export async function submitFundingTopUp(amountPence: number, note: string): Promise<void> {
  const body: Record<string, unknown> = {
    ...requester('recording a top-up'),
    amountPence,
    status: 'pending',
    createdAt: serverTimestamp(),
  }
  if (note.trim()) body.note = note.trim()
  return addDoc(collection(db, 'fundingTopUpRequests'), body).then(waitForRequest)
}

/* The bank balance staff read off the bank. The desk's balance moves to it. */
export async function submitBankBalance(balancePence: number, note: string): Promise<void> {
  const body: Record<string, unknown> = {
    ...requester('setting the bank balance'),
    balancePence,
    status: 'pending',
    createdAt: serverTimestamp(),
  }
  if (note.trim()) body.note = note.trim()
  return addDoc(collection(db, 'fundingBalanceRequests'), body).then(waitForRequest)
}

/* Reads Ferro's Stripe balance on the server and stores it on funding/stripe. */
export async function requestStripeBalance(): Promise<void> {
  const { requestedBy } = requester('refreshing Stripe')
  return addDoc(collection(db, 'stripeBalanceRequests'), {
    requestedBy,
    status: 'pending',
    createdAt: serverTimestamp(),
  }).then(waitForRequest)
}

/* Emails the driver where their order is now. */
export async function requestDriverEmail(paymentIntentId: string): Promise<void> {
  const { requestedBy } = requester('emailing a driver')
  return addDoc(collection(db, 'driverEmailRequests'), {
    requestedBy,
    paymentIntentId,
    status: 'pending',
    createdAt: serverTimestamp(),
  }).then(waitForRequest)
}

/* Who is paying this order. Null clears it. */
export async function assignOrder(paymentIntentId: string, assignee: string | null): Promise<void> {
  const { requestedBy } = requester('assigning an order')
  await setDoc(doc(db, 'paymentDeskAssignments', paymentIntentId), {
    assignee,
    assignedBy: requestedBy,
    assignedAt: serverTimestamp(),
  })
}

/* The names the Assigned list offers. */
export async function saveAssignees(names: string[]): Promise<void> {
  const { requestedBy } = requester('changing the list')
  await setDoc(doc(db, 'paymentDesk', 'assignees'), {
    names,
    updatedBy: requestedBy,
    updatedAt: serverTimestamp(),
  })
}

export function submitAuthorityAction(input: {
  paymentIntentId: string
  action: 'fulfill' | 'fail' | 'already_paid'
  authorityReference?: string
  authorityChargedPence?: number
}): Promise<void> {
  const requestedBy = auth.currentUser?.uid
  if (!requestedBy) return Promise.reject(new Error('Sign in again before updating a payment.'))
  const body: Record<string, unknown> = {
    requestedBy,
    paymentIntentId: input.paymentIntentId,
    action: input.action,
    status: 'pending',
    createdAt: serverTimestamp(),
  }
  if (input.authorityReference) body.authorityReference = input.authorityReference
  if (input.authorityChargedPence !== undefined) body.authorityChargedPence = input.authorityChargedPence
  return addDoc(collection(db, 'authorityPaymentActionRequests'), body).then(waitForRequest)
}
