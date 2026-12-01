import * as logger from "firebase-functions/logger";
import {DocumentReference, FieldValue, Firestore, Timestamp} from "firebase-admin/firestore";
import {ParkingPaymentError, STRIPE_BALANCE} from "./contract";

/* The parts of Stripe's balance object the desk reads. */
export interface StripeBalanceShape {
  livemode?: boolean;
  available?: {amount?: number; currency?: string}[];
  pending?: {amount?: number; currency?: string}[];
}

export interface StripeBalanceSummary {
  /* Money Stripe can pay out now. Can be below zero after refunds. */
  availablePence: number;
  /* Card payments Stripe hasn't released yet. */
  pendingPence: number;
  livemode: boolean;
}

/* A refresh within this long of the last read reuses it. */
export const STRIPE_BALANCE_FRESH_MS = 30_000;

function gbp(rows: StripeBalanceShape["available"]): number {
  let total = 0;
  for (const row of rows ?? []) {
    if (row.currency !== "gbp" || typeof row.amount !== "number" || !Number.isSafeInteger(row.amount)) continue;
    total += row.amount;
  }
  return total;
}

export function stripeBalanceSummary(balance: StripeBalanceShape): StripeBalanceSummary {
  return {
    availablePence: gbp(balance.available),
    pendingPence: gbp(balance.pending),
    livemode: balance.livemode === true,
  };
}

/*
 * The desk asked for Ferro's Stripe balance. It is read with the payments key
 * and kept on funding/stripe, which admins can read. The key never leaves the
 * function.
 */
export async function handleStripeBalanceRequest(
  db: Firestore,
  requestRef: DocumentReference,
  read: () => Promise<StripeBalanceShape>,
  nowMs = Date.now(),
): Promise<void> {
  const snap = await requestRef.get();
  if (!snap.exists || snap.get("status") !== "pending") return;
  const current = await db.doc(STRIPE_BALANCE).get();
  const updatedAt = current.get("updatedAt");
  if (updatedAt instanceof Timestamp && nowMs - updatedAt.toMillis() < STRIPE_BALANCE_FRESH_MS) {
    await requestRef.update({status: "done", completedAt: FieldValue.serverTimestamp()});
    return;
  }
  try {
    const summary = stripeBalanceSummary(await read());
    await db.doc(STRIPE_BALANCE).set({
      ...summary,
      currency: "gbp",
      updatedAt: Timestamp.fromMillis(nowMs),
    });
    await requestRef.update({status: "done", completedAt: FieldValue.serverTimestamp()});
  } catch (err) {
    logger.warn("stripe balance read failed", {name: err instanceof Error ? err.name : "unknown"});
    await requestRef.update({
      status: "error",
      error: err instanceof ParkingPaymentError ? err.message : "We couldn't read the Stripe balance.",
      completedAt: FieldValue.serverTimestamp(),
    });
  }
}
