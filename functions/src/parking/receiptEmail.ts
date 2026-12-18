import {createHash} from "node:crypto";
import {redactCardNumbers} from "./cardGuard";
import {formatPence} from "./fundingMath";

/*
 * The Ferro Autopay receipt (3 Dec 2026): emailed to the driver once Ferro has paid the operator
 * for a parking stay, a Congestion Charge day or an airport drop-off. Ferro blue page, white card,
 * navy text and dark gold accents, built from tables with inline styles so Gmail, Apple Mail and
 * Outlook draw it the same. The card was navy with white text until 4 Dec 2026, but some mail
 * apps drop the card colour and the text vanished on white, so every text colour now reads on white.
 * Driver-facing only: it never carries a Stripe, payout or bank id.
 * The same card goes out when the driver pays, marked PAYMENT RECEIVED until the operator is paid.
 * Refunds use it too (4 Dec 2026), marked REFUNDED or PART REFUNDED, with what went back and why.
 */

export const RECEIPT_SUPPORT_EMAIL = "admin@ferromaps.com";
export const RECEIPT_LOGO_CID = "ferro-logo";

export const RECEIPT_COLORS = {
  page: "#0E9BF7",
  card: "#FFFFFF",
  cardEdge: "#D7DEE8",
  rule: "#E2E8F0",
  gold: "#8A6A12",
  label: "#475569",
  value: "#0B1B33",
  strong: "#0B1B33",
  subtle: "#334155",
  footer: "#64748B",
  badge: "#E3F4EA",
  badgeText: "#13693A",
  receivedBadge: "#FBF1D3",
  receivedBadgeText: "#7A5600",
  refundBadge: "#E0EEFB",
  refundBadgeText: "#0B4A80",
} as const;

export type ReceiptKind = "parking" | "congestion" | "airport";

/* received: the driver has paid Ferro and Ferro is paying the operator. confirmed: the operator is paid.
 * refunded: all of it went back to the driver. part_refunded: the operator charged less, so the
 * difference went back. */
export type ReceiptStage = "received" | "confirmed" | "refunded" | "part_refunded";

/* Why the money went back: Ferro couldn't pay the operator, it was already paid, the operator
 * charged less, or a refund made outside the desk (such as in Stripe). */
export type RefundReason = "not_paid" | "already_paid" | "charged_less" | "other";

/* What the receipt says. Everything here is safe for the driver to read. */
export interface ReceiptData {
  kind: ReceiptKind;
  stage: ReceiptStage;
  plate: string | null;
  location: string;
  operator: string | null;
  /* YYYY-MM-DD, London: the day of the stay, charge or visit. */
  day: string;
  /* The paid stay, when it is known (an hourly stay or added time). */
  startMs: number | null;
  endMs: number | null;
  durationMinutes: number | null;
  paidAtMs: number;
  chargePence: number;
  processingPence: number;
  ferroFeePence: number;
  totalPence: number;
  operatorReference: string | null;
  orderRef: string;
  /* Refunds only: what went back to the driver, and why. */
  refundPence?: number;
  refundReason?: RefundReason;
}

/* The card the driver paid with, read from Stripe when the receipt is sent. */
export interface ReceiptCard {
  brand: string;
  last4: string;
}

export function receiptKind(chargeType: string): ReceiptKind | null {
  if (chargeType === "parking") return "parking";
  if (chargeType === "congestion") return "congestion";
  if (chargeType === "airport") return "airport";
  return null;
}

/* "FP-20261201-0042": the day it was paid and four digits from the payment, so support can match it. */
export function ferroOrderRef(paymentId: string, paidAtMs: number): string {
  const day = londonDay(paidAtMs).replace(/-/g, "");
  const n = parseInt(createHash("sha256").update(paymentId).digest("hex").slice(0, 8), 16) % 10_000;
  return `FP-${day}-${String(n).padStart(4, "0")}`;
}

const TITLES: Record<ReceiptKind, string> = {
  parking: "Parking receipt",
  congestion: "Congestion Charge receipt",
  airport: "Airport drop-off receipt",
};

const CHARGE_LABELS: Record<ReceiptKind, string> = {
  parking: "Parking charge",
  congestion: "Congestion Charge",
  airport: "Drop-off charge",
};

const RECEIVED_SUBJECTS: Record<ReceiptKind, string> = {
  parking: "Parking payment received",
  congestion: "Congestion Charge payment received",
  airport: "Airport drop-off payment received",
};

const REFUND_TITLES: Record<ReceiptKind, string> = {
  parking: "Parking refund",
  congestion: "Congestion Charge refund",
  airport: "Airport drop-off refund",
};

const SUBJECTS: Record<ReceiptStage, Record<ReceiptKind, string>> = {
  received: RECEIVED_SUBJECTS,
  confirmed: TITLES,
  refunded: {
    parking: "Parking payment refunded",
    congestion: "Congestion Charge payment refunded",
    airport: "Airport drop-off payment refunded",
  },
  part_refunded: {
    parking: "Part of your parking payment refunded",
    congestion: "Part of your Congestion Charge payment refunded",
    airport: "Part of your airport drop-off payment refunded",
  },
};

const BADGES: Record<ReceiptStage, string> = {
  received: "PAYMENT RECEIVED",
  confirmed: "PAID & CONFIRMED",
  refunded: "REFUNDED",
  part_refunded: "PART REFUNDED",
};

export function isRefundStage(stage: ReceiptStage): boolean {
  return stage === "refunded" || stage === "part_refunded";
}

export function receiptSubject(r: ReceiptData): string {
  return `Ferro Autopay – ${SUBJECTS[r.stage][r.kind]}`;
}

function cardTitle(r: ReceiptData): string {
  return isRefundStage(r.stage) ? REFUND_TITLES[r.kind] : TITLES[r.kind];
}

function londonParts(ms: number): Record<string, string> {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(new Date(ms));
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}

function londonDay(ms: number): string {
  const p = new Intl.DateTimeFormat("en-CA", {timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit"})
    .format(new Date(ms));
  return p;
}

/* "15:30" */
function clock(ms: number): string {
  const p = londonParts(ms);
  return `${p.hour}:${p.minute}`;
}

/* "1 Dec 2026" */
function date(ms: number): string {
  const p = londonParts(ms);
  return `${p.day} ${p.month} ${p.year}`;
}

/* "Tue 1 Dec 2026" from a YYYY-MM-DD day. */
function dayLabel(day: string): string {
  const ms = Date.parse(`${day}T12:00:00Z`);
  if (!Number.isFinite(ms)) return day;
  const p = londonParts(ms);
  return `${p.weekday} ${p.day} ${p.month} ${p.year}`;
}

/* 120 -> "2 hrs", 60 -> "1 hr", 90 -> "1 hr 30 min", 30 -> "30 min". */
export function receiptDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  const hours = `${h} ${h === 1 ? "hr" : "hrs"}`;
  return m === 0 ? hours : `${hours} ${m} min`;
}

/* "AB12CDE" -> "AB12 CDE" for a current-style UK plate; anything else as stored. */
export function displayPlate(plate: string): string {
  return /^[A-Z]{2}[0-9]{2}[A-Z]{3}$/.test(plate) ? `${plate.slice(0, 4)} ${plate.slice(4)}` : plate;
}

const BRANDS: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  discover: "Discover",
  diners: "Diners Club",
  jcb: "JCB",
  unionpay: "UnionPay",
  cartes_bancaires: "Cartes Bancaires",
};

/* "Visa ending 4242", or null when the card isn't a brand and four digits. */
export function cardLine(card: ReceiptCard | null | undefined): string | null {
  if (!card || !/^[0-9]{4}$/.test(card.last4)) return null;
  const brand = BRANDS[card.brand.toLowerCase()] ?? "Card";
  return `${brand} ending ${card.last4}`;
}

function clean(value: string): string {
  return redactCardNumbers(value).replace(/\s+/g, " ").trim();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function receivedIntro(r: ReceiptData): string {
  if (r.kind === "congestion") {
    return `We've got your payment and we're paying your Congestion Charge for ${dayLabel(r.day)} now. ` +
      "We'll email you again once TfL confirms it.";
  }
  const paying = r.kind === "airport" ?
    `your drop-off charge for ${dayLabel(r.day)}` :
    (r.operator ? clean(r.operator) : "the car park");
  return `We've got your payment and we're paying ${paying} now. We'll email you again once it's confirmed.`;
}

/* Why the money went back, and what the driver should do now. */
function refundIntro(r: ReceiptData): string {
  const operator = r.operator ? clean(r.operator) : null;
  if (r.stage === "part_refunded") {
    const who = r.kind === "congestion" ? "TfL" : operator ?? (r.kind === "airport" ? "The airport" : "The car park");
    const fees = r.ferroFeePence > 0 ?
      (r.processingPence > 0 ? "The Ferro fee and payment processing stay" : "The Ferro fee stays") :
      (r.processingPence > 0 ? "Payment processing stays" : null);
    return `${who} charged less than the price you paid, so we've refunded the difference.` +
      (fees ? ` ${fees} the same.` : "");
  }
  const what = r.kind === "congestion" ? `your Congestion Charge for ${dayLabel(r.day)}` :
    r.kind === "airport" ? `your drop-off charge for ${dayLabel(r.day)}` :
      `your parking${operator ? ` at ${operator}` : ""} on ${dayLabel(r.day)}`;
  if (r.refundReason === "not_paid") {
    const pay = r.kind === "congestion" ? "Please pay TfL yourself as soon as you can, so you don't get a penalty." :
      r.kind === "airport" ? "Please pay the airport yourself as soon as you can, so you don't get a penalty." :
        "If you're still parked, please pay the car park yourself, so you don't get a fine.";
    return `We couldn't pay ${what}, so we've refunded you in full, fees included. ${pay}`;
  }
  if (r.refundReason === "already_paid") {
    return `${what.charAt(0).toUpperCase()}${what.slice(1)} was already paid, so we've refunded you in full, ` +
      "fees included. There's nothing more to do.";
  }
  return "Your payment has been refunded in full, fees included.";
}

function intro(r: ReceiptData): string {
  if (r.stage === "received") return receivedIntro(r);
  if (isRefundStage(r.stage)) return refundIntro(r);
  if (r.kind === "congestion") {
    return `Your Congestion Charge for ${dayLabel(r.day)} is paid, so no penalty to worry about.`;
  }
  if (r.kind === "airport") {
    return `Your drop-off charge for ${dayLabel(r.day)} is paid, so no penalty to worry about.`;
  }
  if (r.endMs !== null) {
    const sameDay = londonDay(r.endMs) === londonDay(r.paidAtMs);
    const until = sameDay ? clock(r.endMs) : `${clock(r.endMs)} on ${dayLabel(londonDay(r.endMs))}`;
    return `Your parking is paid. You're covered until ${until}, so no fine to worry about.`;
  }
  return "Your parking is paid, so no fine to worry about.";
}

interface Row {
  label: string;
  value: string;
  style?: "strong" | "mono" | "total";
  ruleBefore?: boolean;
}

function rows(r: ReceiptData, card: ReceiptCard | null | undefined): Row[] {
  const out: Row[] = [];
  out.push({label: "Vehicle", value: r.plate ? displayPlate(r.plate) : "Not given", style: "strong"});
  out.push({label: r.kind === "congestion" ? "Zone" : "Location", value: clean(r.location)});
  if (r.operator) out.push({label: "Operator", value: clean(r.operator)});
  if (r.kind === "parking" && r.startMs !== null && r.endMs !== null) {
    const length = r.durationMinutes ? ` (${receiptDuration(r.durationMinutes)})` : "";
    out.push({label: "Parked", value: `${clock(r.startMs)} – ${clock(r.endMs)}${length}`});
  } else if (r.kind === "airport" && r.durationMinutes) {
    out.push({label: "Visit", value: `${dayLabel(r.day)} (${receiptDuration(r.durationMinutes)})`});
  } else {
    out.push({label: r.kind === "parking" ? "Date" : "Day", value: dayLabel(r.day)});
  }
  out.push({label: "Paid at", value: `${clock(r.paidAtMs)} UK · ${date(r.paidAtMs)}`});
  if (isRefundStage(r.stage)) return [...out, ...refundRows(r, card)];
  out.push({label: CHARGE_LABELS[r.kind], value: formatPence(r.chargePence)});
  if (r.processingPence > 0) out.push({label: "Payment processing", value: formatPence(r.processingPence)});
  if (r.ferroFeePence > 0) out.push({label: "Ferro fee", value: formatPence(r.ferroFeePence)});
  out.push({label: "Total paid", value: formatPence(r.totalPence), style: "total", ruleBefore: true});
  const paidWith = cardLine(card);
  if (paidWith) out.push({label: "Paid with", value: paidWith});
  if (r.operatorReference) out.push({label: "Operator reference", value: clean(r.operatorReference), style: "mono"});
  out.push({label: "Ferro order", value: r.orderRef, style: "mono"});
  return out;
}

/* A refund shows what the driver paid, what went back and to which card. The operator reference
 * only when the operator was paid (a part refund). */
function refundRows(r: ReceiptData, card: ReceiptCard | null | undefined): Row[] {
  const out: Row[] = [];
  out.push({label: "You paid", value: formatPence(r.totalPence)});
  out.push({label: "Refunded", value: formatPence(r.refundPence ?? r.totalPence), style: "total", ruleBefore: true});
  const to = cardLine(card);
  if (to) out.push({label: "Refunded to", value: to});
  if (r.stage === "part_refunded" && r.operatorReference) {
    out.push({label: "Operator reference", value: clean(r.operatorReference), style: "mono"});
  }
  out.push({label: "Ferro order", value: r.orderRef, style: "mono"});
  return out;
}

/* The plain-text part, for clients that show no HTML and for screen readers. */
export function receiptText(r: ReceiptData, card?: ReceiptCard | null): string {
  return [
    receiptSubject(r),
    BADGES[r.stage],
    "",
    intro(r),
    "",
    ...rows(r, card).map((row) => `${row.label}: ${row.value}`),
    "",
    `Questions? ${RECEIPT_SUPPORT_EMAIL}`,
  ].join("\n");
}

const FONT = "-apple-system,BlinkMacSystemFont,'Helvetica Neue',Helvetica,Arial,sans-serif";
const MONO = "SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";

function rowHtml(row: Row): string {
  const c = RECEIPT_COLORS;
  const rule = row.ruleBefore ? `border-top:1px solid ${c.rule};` : "";
  const pad = row.style === "total" ? "padding:14px 0 12px 0;" : "padding:9px 0;";
  const label = row.style === "total" ?
    `color:${c.gold};font-weight:700;font-size:14px;` :
    `color:${c.label};font-size:14px;`;
  let value: string;
  if (row.style === "total") value = `color:${c.gold};font-weight:700;font-size:16px;`;
  else if (row.style === "strong") value = `color:${c.strong};font-weight:700;font-size:14px;`;
  else if (row.style === "mono") value = `color:${c.value};font-family:${MONO};font-size:12px;`;
  else value = `color:${c.value};font-size:14px;`;
  return `<tr>
<td align="left" valign="top" style="${rule}${pad}${label}font-family:${FONT};line-height:18px;white-space:nowrap;padding-right:16px;">${escapeHtml(row.label)}</td>
<td align="right" valign="top" style="${rule}${pad}${value}${row.style === "mono" ? "" : `font-family:${FONT};`}line-height:18px;">${escapeHtml(row.value)}</td>
</tr>`;
}

/* The HTML part. The logo is the inline image `cid:ferro-logo`, attached by the sender. */
export function receiptHtml(r: ReceiptData, card?: ReceiptCard | null): string {
  const c = RECEIPT_COLORS;
  const title = cardTitle(r);
  const text = intro(r);
  const refund = isRefundStage(r.stage);
  const received = r.stage === "received";
  const badge = refund ? c.refundBadge : received ? c.receivedBadge : c.badge;
  const badgeText = refund ? c.refundBadgeText : received ? c.receivedBadgeText : c.badgeText;
  const badgeLabel = `${r.stage === "confirmed" ? "&#10003; " : ""}${escapeHtml(BADGES[r.stage])}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${escapeHtml(title)}</title>
<style>
@media only screen and (max-width: 480px) {
  .fm-card { padding: 28px 18px 24px 18px !important; }
  .fm-page { padding: 16px 8px !important; }
}
</style>
</head>
<body style="margin:0;padding:0;background-color:${c.page};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escapeHtml(text)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${c.page}" style="background-color:${c.page};">
<tr><td class="fm-page" align="center" style="padding:32px 12px;">
<table role="presentation" width="558" cellpadding="0" cellspacing="0" border="0" bgcolor="${c.card}" style="width:100%;max-width:558px;background-color:${c.card};border:1px solid ${c.cardEdge};border-radius:12px;">
<tr><td class="fm-card" style="padding:34px 36px 30px 36px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" style="padding:0 0 10px 0;">
<img src="cid:${RECEIPT_LOGO_CID}" width="56" height="56" alt="Ferro Maps" style="display:block;width:56px;height:56px;border:0;border-radius:12px;outline:none;text-decoration:none;">
</td></tr>
<tr><td align="center" style="padding:0 0 12px 0;font-family:${FONT};font-size:12px;line-height:16px;font-weight:700;letter-spacing:3px;color:${c.gold};">FERRO AUTOPAY</td></tr>
<tr><td align="center" style="padding:0 0 14px 0;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td bgcolor="${badge}" style="background-color:${badge};border-radius:12px;padding:4px 14px;font-family:${FONT};font-size:12px;line-height:16px;font-weight:700;color:${badgeText};">${badgeLabel}</td>
</tr></table>
</td></tr>
<tr><td align="center" style="padding:0 0 8px 0;font-family:${FONT};font-size:22px;line-height:28px;font-weight:700;color:${c.strong};">${escapeHtml(title)}</td></tr>
<tr><td align="center" style="padding:0 0 26px 0;font-family:${FONT};font-size:14px;line-height:20px;color:${c.subtle};">${escapeHtml(text)}</td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${c.rule};border-bottom:1px solid ${c.rule};">
<tr><td style="padding:4px 2px 4px 2px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${rows(r, card).map(rowHtml).join("\n")}
</table>
</td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" style="padding:24px 0 0 0;font-family:${FONT};font-size:12px;line-height:16px;color:${c.footer};">Questions? <a href="mailto:${RECEIPT_SUPPORT_EMAIL}" style="color:${c.footer};text-decoration:underline;">${RECEIPT_SUPPORT_EMAIL}</a></td></tr>
</table>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
