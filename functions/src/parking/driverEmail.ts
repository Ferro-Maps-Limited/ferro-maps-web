import {DocumentReference, FieldValue, Firestore, Timestamp} from "firebase-admin/firestore";
import {AUTHORITY_PAYMENTS, isPaymentIntentId} from "./contract";
import {noticeInput} from "./authorityJobs";
import {
  fulfilledNotice,
  paidNotice,
  readNotices,
  refundedNotice,
  refundReasonFor,
  writeMissingNotices,
  type Notice,
} from "./notices";

/* A second press within this long is refused, so a double click sends one email. */
export const DRIVER_EMAIL_GAP_MS = 60_000;

/*
 * The email the desk's Email driver button sends: where the order is now.
 * Waiting or open: we have the payment and are paying the operator. Paid: the
 * operator payment is done, with its reference. Refunded: the refund and why.
 * Parking, Congestion Charge and airport orders get the Ferro Autopay receipt
 * card for all three. Each press is its own outbox doc, so the email can be sent again.
 */
export function deskEmailNotice(
  paymentIntentId: string,
  requestId: string,
  job: Record<string, unknown>,
): Notice | null {
  const input = noticeInput(paymentIntentId, job);
  let notice: Notice;
  switch (job.status) {
  case "open":
  case "queued":
    notice = paidNotice(input);
    break;
  case "fulfilled":
    notice = fulfilledNotice(input);
    break;
  case "failed":
  case "already_paid":
  case "expired":
    notice = refundedNotice(input, refundReasonFor(job.status));
    break;
  default:
    return null;
  }
  return {...notice, id: `${paymentIntentId}:desk:${requestId}`, event: `desk_${notice.event}`};
}

async function fail(requestRef: DocumentReference, error: string): Promise<void> {
  await requestRef.update({status: "error", error, completedAt: FieldValue.serverTimestamp()});
}

export async function handleDriverEmailRequest(
  db: Firestore,
  requestRef: DocumentReference,
  nowMs = Date.now(),
): Promise<void> {
  const snap = await requestRef.get();
  if (!snap.exists || snap.get("status") !== "pending") return;
  const paymentIntentId = snap.get("paymentIntentId");
  if (!isPaymentIntentId(paymentIntentId)) {
    await fail(requestRef, "This request isn't valid.");
    return;
  }
  const jobRef = db.collection(AUTHORITY_PAYMENTS).doc(paymentIntentId);
  await db.runTransaction(async (tx) => {
    const request = await tx.get(requestRef);
    if (request.get("status") !== "pending") return;
    const job = await tx.get(jobRef);
    const refuse = (error: string) =>
      tx.update(requestRef, {status: "error", error, completedAt: FieldValue.serverTimestamp()});
    if (!job.exists) {
      refuse("We couldn't find this order.");
      return;
    }
    const data = job.data() ?? {};
    if (typeof data.uid !== "string" || !data.uid) {
      refuse("This order has no driver.");
      return;
    }
    const last = data.driverEmailedAt;
    if (last instanceof Timestamp && nowMs - last.toMillis() < DRIVER_EMAIL_GAP_MS) {
      refuse("This driver was emailed under a minute ago.");
      return;
    }
    const notice = deskEmailNotice(paymentIntentId, requestRef.id, data);
    if (!notice) {
      refuse("This order has nothing to email yet.");
      return;
    }
    const rows = await readNotices(tx, db, [notice]);
    writeMissingNotices(tx, rows);
    tx.update(jobRef, {
      driverEmailedAt: Timestamp.fromMillis(nowMs),
      driverEmailCount: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.update(requestRef, {status: "done", completedAt: FieldValue.serverTimestamp()});
  });
}
