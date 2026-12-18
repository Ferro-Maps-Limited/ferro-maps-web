import {createHash} from "crypto";

// Status values written on parkingPayments. The server is the only writer.
export const PARKING_STATUSES = [
  "created",
  "processing",
  "paid",
  "failed",
  "canceled",
  "refund_pending",
  "partially_refunded",
  "refunded",
] as const;

export type ParkingStatus = typeof PARKING_STATUSES[number];

export type ParkingErrorCode =
  | "permission-denied"
  | "failed-precondition"
  | "not-found"
  | "invalid-argument"
  | "unavailable"
  | "deadline-exceeded"
  | "internal"
  | "duration-invalid"
  | "duration-required"
  | "open-payment-in-progress"
  | "already-paid"
  | "stay-ended"
  // A stepped-price car park outside its charging times: nothing to pay now.
  | "no-charge-now"
  // A road charge whose payment deadline has passed: the authority's penalty applies.
  | "past-deadline";

export class ParkingPaymentError extends Error {
  readonly errorCode: ParkingErrorCode;

  constructor(errorCode: ParkingErrorCode, message: string) {
    super(message);
    this.name = "ParkingPaymentError";
    this.errorCode = errorCode;
  }
}

export const REQUESTS = "parkingPaymentRequests";
export const PAYMENTS = "parkingPayments";
export const PLACES = "places";
export const STRIPE_CUSTOMERS = "stripeCustomers";
export const OPERATOR_FORWARDS = "operatorForwards";
export const STRIPE_SYNC_PATH = "stripeSync/cursor";
export const AUTHORITY_PAYMENTS = "authorityPayments";
export const FUNDING_LEDGER = "fundingLedger";
export const FUNDING_STATE = "funding/state";
export const PAYMENT_NOTIFICATIONS = "paymentNotifications";
export const PAYMENT_ALERT_MARKERS = "paymentAlertMarkers";
export const AUTHORITY_ACTIONS = "authorityPaymentActionRequests";
export const FUNDING_TOPUPS = "fundingTopUpRequests";
export const FUNDING_BALANCE_REQUESTS = "fundingBalanceRequests";
export const STRIPE_BALANCE_REQUESTS = "stripeBalanceRequests";
export const STRIPE_BALANCE = "funding/stripe";
export const DRIVER_EMAIL_REQUESTS = "driverEmailRequests";
export const PAYMENTS_CONFIG = "config/parkingPayments";

/**
 * How long a flat-priced stay (no durationMinutes) counts as running, so a
 * second payment by the same driver at the same place is refused. A priced
 * stay runs for its own durationMinutes.
 */
export const FLAT_STAY_GUARD_MINUTES = 120;

/** Statuses where the driver has paid, or may still be charged, for a stay. */
export const STAY_HOLDING_STATUSES: readonly ParkingStatus[] = ["processing", "paid", "partially_refunded"];

/**
 * Ferro's own fee on every in-app charge. `config/flags.ferroFee` false takes
 * it off every new payment (Nafiu, 18 Dec 2026); missing or true keeps it on.
 */
export const FERRO_FEE_PENCE = 160;
/** The Stripe charge, also on every in-app charge: 1.5% of the parking or authority amount. */
export const STRIPE_CHARGE_BASIS_POINTS = 150;

// The Stripe charge for one charge, in whole pence, rounded to the nearest
// penny (half a penny rounds up).
export function stripeChargePence(chargePence: number): number {
  return Math.round((chargePence * STRIPE_CHARGE_BASIS_POINTS) / 10_000);
}

// Everything the driver pays on top of one charge: the Stripe charge plus the
// Ferro fee. This is `feePence` on requests and payments, so `amount` is still
// `parkingPence + feePence` for every app version; `stripeChargePence` is its
// Stripe part.
export function serviceFeePence(chargePence: number, ferroFeePence: number = FERRO_FEE_PENCE): number {
  return stripeChargePence(chargePence) + ferroFeePence;
}

/* The Ferro fee for a new payment: 0 while config/flags.ferroFee is false. */
export function ferroFeeFromFlags(flags: Record<string, unknown> | undefined): number {
  return flags?.ferroFee === false ? 0 : FERRO_FEE_PENCE;
}

/** Stripe's GBP minimum. Not in the contract; a guard so a bad place price fails here. */
export const MIN_TOTAL_PENCE = 30;
/** Safety cap (£1,000). Not in the contract. */
export const MAX_TOTAL_PENCE = 100_000;
export const PENDING_AFTER_MS = 2 * 60 * 1000;
export const ABANDON_AFTER_MS = 2 * 60 * 60 * 1000;
export const REQUEST_TTL_MS = 24 * 60 * 60 * 1000;
export const FORWARD_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const RECONCILE_LOOKBACK_SEC = 24 * 60 * 60;
export const RECONCILE_PAGE_SIZE = 50;

const OPERATORS: Record<string, string> = {
  ringgo: "RingGo",
  paybyphone: "PayByPhone",
  justpark: "JustPark",
};

// Forward only. A succeeded PaymentIntent is applied as created → processing → paid
// so the plate can be registered on the way into processing. failed is written only
// after the PaymentIntent is canceled, and it sticks. canceled sticks.
// A partial refund is partially_refunded. A won dispute may return refund_pending to paid.
const FORWARD: Record<ParkingStatus, readonly ParkingStatus[]> = {
  created: ["processing", "failed", "canceled", "refund_pending"],
  processing: ["paid", "failed", "canceled", "refund_pending"],
  failed: [],
  paid: ["refund_pending", "partially_refunded", "refunded"],
  refund_pending: ["partially_refunded", "refunded", "paid"],
  partially_refunded: ["refund_pending", "refunded"],
  canceled: [],
  refunded: [],
};

export function isParkingStatus(value: unknown): value is ParkingStatus {
  return typeof value === "string" && (PARKING_STATUSES as readonly string[]).includes(value);
}

export function mergeStatus(current: string | undefined, incoming: ParkingStatus): ParkingStatus {
  if (!isParkingStatus(current)) return incoming;
  if (current === incoming) return current;
  return FORWARD[current].includes(incoming) ? incoming : current;
}

// Stripe `succeeded` is `paid`, but the only path from `created` is through `processing`.
export function resolveStatus(current: string | undefined, incoming: ParkingStatus): ParkingStatus {
  if (current === "created" && incoming === "paid") {
    return mergeStatus(mergeStatus("created", "processing"), "paid");
  }
  return mergeStatus(current, incoming);
}

function boundedIdempotencyKey(raw: string): string {
  if (raw.length <= 255) return raw;
  return `p_${createHash("sha256").update(raw).digest("hex")}`;
}

// Flat stays have no duration. The dash keeps the key stable when the client
// sends a duration the server ignores.
function durationKeyPart(durationMinutes: number | null): string {
  return durationMinutes === null ? "-" : String(durationMinutes);
}

// One PaymentIntent per driver, place, visit, duration, and amount.
// Stripe allows 255 characters. A different duration or amount is a new key,
// so the open PaymentIntent for the old price can be canceled first.
export function paymentIntentIdempotencyKey(
  uid: string,
  placeId: string,
  visitId: string,
  durationMinutes: number | null,
  amount: number,
): string {
  return boundedIdempotencyKey(
    `${uid}:${placeId}:${visitId}:${durationKeyPart(durationMinutes)}:${amount}`,
  );
}

// A failed or canceled PaymentIntent keeps its idempotency key. A retry uses a new one.
export function retryIdempotencyKey(
  uid: string,
  placeId: string,
  visitId: string,
  previousPaymentId: string,
  durationMinutes: number | null,
  amount: number,
): string {
  const base = `${uid}:${placeId}:${visitId}:${durationKeyPart(durationMinutes)}:${amount}`;
  return boundedIdempotencyKey(`${base}:${previousPaymentId}`);
}

export const CHARGE_TYPES = [
  "parking",
  "congestion",
  "ulez",
  "tunnel",
  "heathrow_dropoff",
  "pcn",
  "airport",
] as const;

export type ChargeType = typeof CHARGE_TYPES[number];

// A missing chargeType is parking, so the shipped iOS create body stays valid.
export function chargeTypeFrom(value: unknown): ChargeType | null {
  if (value === undefined) return "parking";
  if (typeof value === "string" && (CHARGE_TYPES as readonly string[]).includes(value)) {
    return value as ChargeType;
  }
  return null;
}

export function chargeIdempotencyKey(uid: string, chargeType: string, reference: string): string {
  return boundedIdempotencyKey(`${uid}:${chargeType}:${reference}`);
}

export function chargeRetryIdempotencyKey(
  uid: string,
  chargeType: string,
  reference: string,
  previousPaymentId: string,
): string {
  return boundedIdempotencyKey(`${uid}:${chargeType}:${reference}:${previousPaymentId}`);
}

// One Stripe refund per PaymentIntent. A second refund with a different amount
// would be rejected by Stripe, which is what we want: phase 1 refunds once.
export function refundIdempotencyKey(paymentIntentId: string): string {
  return `refund:${paymentIntentId}`;
}

export function httpsUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length < 9 || value.length > 500) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  return url.toString();
}

export function canonicalOperator(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const key = value.toLowerCase().replace(/[^a-z0-9]/g, "");
  return OPERATORS[key] ?? null;
}

// Letters and digits only, no spaces, compared case-insensitively.
export function normalizePlate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const compact = value.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z0-9]{1,10}$/.test(compact)) return null;
  return compact;
}

export function isSafeId(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length < 1 || value.length > 128) return false;
  if (value === "." || value === "..") return false;
  if (value.includes("/")) return false;
  if (/\s/.test(value)) return false;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return false;
  }
  return true;
}

export function isPaymentIntentId(value: unknown): value is string {
  return typeof value === "string" && /^pi_[A-Za-z0-9]+$/.test(value) && value.length <= 128;
}

export function shortText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > max) return null;
  return trimmed;
}

export function wholePence(value: unknown, min: number): number | null {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) return null;
  if (value < min || value > MAX_TOTAL_PENCE) return null;
  return value;
}

export function statusFromStripe(status: string, failedAttempt: boolean): ParkingStatus {
  if (status === "succeeded") return "paid";
  if (status === "processing") return "processing";
  if (status === "canceled") return "canceled";
  if (status === "requires_payment_method" && failedAttempt) return "failed";
  return "created";
}

export function failureReasonFor(status: ParkingStatus, previous: string | null): string | null {
  if (status === "failed") return "The payment didn't go through.";
  if (status === "canceled") return "The payment was canceled.";
  if (status === "refunded") return "The payment was refunded.";
  if (status === "partially_refunded") return "Part of the payment was refunded.";
  if (status === "refund_pending") return previous ?? "The payment is being reviewed.";
  return null;
}

export function plateClearedOn(status: ParkingStatus): boolean {
  return status === "failed" ||
    status === "canceled" ||
    status === "refunded" ||
    status === "partially_refunded";
}
