import { addDoc, collection, onSnapshot, serverTimestamp, type DocumentReference } from 'firebase/firestore'
import { auth, db } from './firebase'

// The issues the server knows (functions/src/newsletter/issues.ts). Add a row
// here when a new issue is added there.
export const NEWSLETTER_ISSUES = [
  { id: 'issue-1', subject: 'Find a car park, see the price, pay in Ferro' },
] as const

export type NewsletterMode = 'dry-run' | 'test' | 'send'

export type NewsletterResult = {
  mode: NewsletterMode
  issueId: string
  subject: string
  recipients?: number
  skippedNewsletter?: number
  sent?: number
  alreadySent?: number
  inFlight?: number
  failed?: number
  unsubscribeLinked?: boolean
  preview?: { html: string; text: string }
}

// A real send to many people can take minutes; the server allows nine.
const TIMEOUT_MS: Record<NewsletterMode, number> = {
  'dry-run': 60_000,
  test: 60_000,
  send: 10 * 60_000,
}

function waitForResult(ref: DocumentReference, mode: NewsletterMode): Promise<NewsletterResult> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      unsubscribe()
      reject(new Error('No answer from the server yet. Check the history below before trying again.'))
    }, TIMEOUT_MS[mode])
    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        const data = snap.data()
        if (!data || data.status === 'pending' || data.status === 'running') return
        clearTimeout(timeout)
        unsubscribe()
        if (data.status === 'done') resolve(data.result as NewsletterResult)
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

export async function requestNewsletter(
  issueId: string,
  mode: NewsletterMode,
  to?: string,
): Promise<NewsletterResult> {
  const uid = auth.currentUser?.uid
  if (!uid) throw new Error('Sign in again first.')
  const body: Record<string, unknown> = {
    requestedBy: uid,
    issueId,
    mode,
    status: 'pending',
    createdAt: serverTimestamp(),
  }
  if (mode === 'test') body.to = (to ?? '').trim()
  const ref = await addDoc(collection(db, 'newsletterSendRequests'), body)
  return waitForResult(ref, mode)
}
