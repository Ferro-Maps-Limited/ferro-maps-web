import assert from "node:assert/strict";
import {describe, it} from "node:test";
import {
  cardLine,
  displayPlate,
  ferroOrderRef,
  receiptDuration,
  receiptHtml,
  receiptKind,
  receiptSubject,
  receiptText,
  RECEIPT_COLORS,
  RECEIPT_LOGO_CID,
  type ReceiptData,
} from "../src/parking/receiptEmail";
import {
  paidNotice,
  receiptFromDoc,
  receiptFromJob,
  receiptMessage,
  refundedNotice,
  PAYMENTS_EMAIL,
  type JobNoticeInput,
} from "../src/parking/notices";
import {deskEmailNotice} from "../src/parking/driverEmail";
import {sendgridMessage} from "../src/parking/onPaymentNotificationCreated";
import {Mail} from "@sendgrid/helpers/classes";

const at = (s: string) => Date.parse(s);

/* The sample in the design: a 2-hour stay in Westminster, paid at 13:31 on 1 Dec 2026. */
const sample: ReceiptData = {
  kind: "parking",
  stage: "confirmed",
  plate: "AB12CDE",
  location: "Bay 4412, Wardour St, Westminster W1",
  operator: "Westminster City Council",
  day: "2026-12-01",
  startMs: at("2026-12-01T13:30:00Z"),
  endMs: at("2026-12-01T15:30:00Z"),
  durationMinutes: 120,
  paidAtMs: at("2026-12-01T13:31:00Z"),
  chargePence: 980,
  processingPence: 35,
  ferroFeePence: 160,
  totalPence: 1175,
  operatorReference: "WM-5528173",
  orderRef: "FP-20261201-0042",
};
const visa = {brand: "visa", last4: "4242"};

function job(over: Partial<JobNoticeInput> = {}): JobNoticeInput {
  return {
    paymentIntentId: "pi_3SecretStripeId",
    uid: "alice",
    plate: "AB12CDE",
    occurredOn: "2026-12-01",
    zone: "Wardour St",
    chargeType: "parking",
    authorityPence: 980,
    driverAmountPence: 1175,
    feePence: 195,
    stripeChargePence: 35,
    paymentUrl: "https://operator.example/pay/secret-path",
    authorityReference: "WM-5528173",
    durationMinutes: 120,
    stayEndsAtMs: at("2026-12-01T15:30:00Z"),
    operator: "Westminster City Council",
    address: "Bay 4412, Wardour St, Westminster W1",
    paidAtMs: at("2026-12-01T13:31:00Z"),
    ...over,
  };
}

describe("Ferro Autopay receipt", () => {
  it("has the subject, badge, title and every row of the design", () => {
    assert.equal(receiptSubject(sample), "Ferro Autopay – Parking receipt");
    const text = receiptText(sample, visa);
    assert.deepEqual(text.split("\n"), [
      "Ferro Autopay – Parking receipt",
      "PAID & CONFIRMED",
      "",
      "Your parking is paid. You're covered until 15:30, so no fine to worry about.",
      "",
      "Vehicle: AB12 CDE",
      "Location: Bay 4412, Wardour St, Westminster W1",
      "Operator: Westminster City Council",
      "Parked: 13:30 – 15:30 (2 hrs)",
      "Paid at: 13:31 UK · 1 Dec 2026",
      "Parking charge: £9.80",
      "Payment processing: £0.35",
      "Ferro fee: £1.60",
      "Total paid: £11.75",
      "Paid with: Visa ending 4242",
      "Operator reference: WM-5528173",
      "Ferro order: FP-20261201-0042",
      "",
      "Questions? admin@ferromaps.com",
    ]);
    const html = receiptHtml(sample, visa);
    for (const piece of ["FERRO AUTOPAY", "PAID &amp; CONFIRMED", "Parking receipt", "AB12 CDE", "£11.75",
      "Visa ending 4242", "WM-5528173", "FP-20261201-0042", "mailto:admin@ferromaps.com", `cid:${RECEIPT_LOGO_CID}`]) {
      assert.ok(html.includes(piece), piece);
    }
  });

  it("keeps every word readable on the white card, even where a mail app drops colours", () => {
    // Nafiu, 4 Dec 2026: the paid receipt showed a white card with its white text invisible.
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const v = parseInt(hex.slice(i, i + 2), 16) / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const c = RECEIPT_COLORS;
    for (const [name, text] of Object.entries({gold: c.gold, label: c.label, value: c.value,
      strong: c.strong, subtle: c.subtle, footer: c.footer})) {
      assert.ok(contrast(text, "#FFFFFF") >= 4.5, `${name} on white`);
    }
    assert.ok(contrast(c.badgeText, c.badge) >= 4.5, "paid badge");
    assert.ok(contrast(c.receivedBadgeText, c.receivedBadge) >= 4.5, "received badge");
    assert.ok(contrast(c.badgeText, "#FFFFFF") >= 4.5, "paid badge without its fill");
    assert.ok(contrast(c.receivedBadgeText, "#FFFFFF") >= 4.5, "received badge without its fill");
    assert.ok(contrast(c.refundBadgeText, c.refundBadge) >= 4.5, "refund badge");
    assert.ok(contrast(c.refundBadgeText, "#FFFFFF") >= 4.5, "refund badge without its fill");
  });

  it("uses the Ferro colours and email-safe markup", () => {
    const html = receiptHtml(sample, visa);
    for (const colour of [RECEIPT_COLORS.page, RECEIPT_COLORS.card, RECEIPT_COLORS.gold]) {
      assert.ok(html.includes(colour), colour);
    }
    assert.equal(RECEIPT_COLORS.page, "#0E9BF7");
    assert.equal(RECEIPT_COLORS.card, "#FFFFFF");
    assert.equal(RECEIPT_COLORS.gold, "#8A6A12");
    assert.ok(html.includes("role=\"presentation\""));
    assert.doesNotMatch(html, /display:\s*(flex|grid)|<script|<link|<svg|position:\s*absolute/i);
    assert.doesNotMatch(html, /src="https?:/, "no remote images: the logo is inline");
  });

  it("never shows a payment id, a payout or the operator's payment link", () => {
    const receipt = receiptFromJob(job(), "parking");
    const html = receiptHtml(receipt, visa);
    const text = receiptText(receipt, visa);
    for (const body of [html, text, JSON.stringify(receipt)]) {
      assert.doesNotMatch(body, /pi_|ch_|po_|acct_|tr_|secret|operator\.example|monzo/i);
    }
  });

  it("escapes place names from the sheets", () => {
    const html = receiptHtml({...sample, location: "<script>alert(1)</script> & Co"}, null);
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt; &amp; Co"));
    assert.doesNotMatch(html, /<script>/);
  });

  it("builds the parking receipt from the job", () => {
    const r = receiptFromJob(job(), "parking");
    assert.equal(r.location, "Bay 4412, Wardour St, Westminster W1");
    assert.equal(r.startMs, at("2026-12-01T13:30:00Z"));
    assert.equal(r.chargePence, 980);
    assert.equal(r.processingPence, 35);
    assert.equal(r.ferroFeePence, 160);
    assert.equal(r.totalPence, 1175);
    assert.match(r.orderRef, /^FP-20261201-\d{4}$/);
    assert.equal(r.orderRef, ferroOrderRef("pi_3SecretStripeId", at("2026-12-01T13:31:00Z")), "the same every time");
  });

  it("shows what the operator actually charged when part was refunded", () => {
    const r = receiptFromJob(job({authorityChargedPence: 900, refundedPence: 80}), "parking");
    assert.equal(r.chargePence, 900);
    assert.equal(r.totalPence, 1095);
  });

  it("a flat-priced stay shows its date, not times", () => {
    const text = receiptText(receiptFromJob(job({durationMinutes: null, stayEndsAtMs: null}), "parking"));
    assert.ok(text.includes("Date: Tue 1 Dec 2026"));
    assert.ok(text.includes("Your parking is paid, so no fine to worry about."));
    assert.ok(!text.includes("Parked:"));
    assert.ok(!text.includes("Paid with:"), "no card line without a card");
  });

  it("words the Congestion Charge and airport receipts for what they are", () => {
    const cc = receiptFromJob(job({chargeType: "congestion", zone: "London Congestion Charge", operator: "congestion",
      address: null, authorityPence: 1800, driverAmountPence: 1987, feePence: 187, stripeChargePence: 27,
      durationMinutes: null, stayEndsAtMs: null, occurredOn: "2026-12-02"}), "congestion");
    assert.equal(receiptSubject(cc), "Ferro Autopay – Congestion Charge receipt");
    const ccText = receiptText(cc);
    assert.ok(ccText.includes("Your Congestion Charge for Wed 2 Dec 2026 is paid, so no penalty to worry about."));
    assert.ok(ccText.includes("Zone: London Congestion Charge"));
    assert.ok(ccText.includes("Operator: Transport for London"));
    assert.ok(ccText.includes("Congestion Charge: £18.00"));
    assert.ok(ccText.includes("Total paid: £19.87"));

    const air = receiptFromJob(job({chargeType: "airport", zone: "Gatwick North Terminal Forecourt", operator: "airport",
      durationMinutes: 12, stayEndsAtMs: null, occurredOn: "2026-12-02"}), "airport");
    const airText = receiptText(air);
    assert.equal(receiptSubject(air), "Ferro Autopay – Airport drop-off receipt");
    assert.ok(airText.includes("Location: Gatwick North Terminal Forecourt"));
    assert.ok(airText.includes("Visit: Wed 2 Dec 2026 (12 min)"));
    assert.ok(!airText.includes("Operator:"), "the charge type is not an operator name");
    assert.equal(receiptKind("pcn"), null, "other charges keep the plain email");
  });

  it("reads London time in winter and summer", () => {
    const summer = receiptText({...sample, paidAtMs: at("2026-07-01T12:31:00Z"), startMs: at("2026-07-01T12:30:00Z"),
      endMs: at("2026-07-01T14:30:00Z"), day: "2026-07-01"});
    assert.ok(summer.includes("Paid at: 13:31 UK · 1 Jul 2026"));
    assert.ok(summer.includes("Parked: 13:30 – 15:30 (2 hrs)"));
  });

  it("formats plates, stays and cards for the driver", () => {
    assert.equal(displayPlate("AB12CDE"), "AB12 CDE");
    assert.equal(displayPlate("K123ABC"), "K123ABC");
    assert.equal(receiptDuration(120), "2 hrs");
    assert.equal(receiptDuration(60), "1 hr");
    assert.equal(receiptDuration(90), "1 hr 30 min");
    assert.equal(receiptDuration(30), "30 min");
    assert.equal(cardLine({brand: "mastercard", last4: "4444"}), "Mastercard ending 4444");
    assert.equal(cardLine({brand: "weird", last4: "1234"}), "Card ending 1234");
    assert.equal(cardLine({brand: "visa", last4: "4242424242424242"}), null, "never more than four digits");
    assert.equal(cardLine(null), null);
  });

  it("goes out marked PAYMENT RECEIVED when the driver pays, before the operator is paid", () => {
    const notice = paidNotice(job({chargeType: "parking", operator: "ParkingEye", authorityReference: null}));
    assert.equal(notice.id, "pi_3SecretStripeId:paid");
    assert.equal(notice.subject, "Ferro Autopay – Parking payment received");
    const r = notice.receipt as ReceiptData;
    assert.equal(r.stage, "received");
    assert.equal(r.operatorReference, null);
    assert.equal(r.totalPence, 1175);
    assert.equal(r.orderRef, receiptFromJob(job(), "parking").orderRef, "the same Ferro order number as the receipt");
    const text = receiptText(r, visa);
    assert.equal(text.split("\n")[1], "PAYMENT RECEIVED");
    assert.ok(text.includes("We've got your payment and we're paying ParkingEye now. " +
      "We'll email you again once it's confirmed."));
    assert.ok(!text.includes("covered until"), "not covered until the operator is paid");
    const html = receiptHtml(r, visa);
    assert.ok(html.includes("PAYMENT RECEIVED") && !html.includes("PAID &amp; CONFIRMED"));
    assert.ok(html.includes(RECEIPT_COLORS.receivedBadge));
    // What the driver reads: the subject, both parts and the stored receipt (the outbox keeps the id for itself).
    for (const body of [notice.subject ?? "", html, text, JSON.stringify(r)]) {
      assert.doesNotMatch(body, /pi_|operator\.example|secret-path/);
    }

    const cc = paidNotice(job({chargeType: "congestion", zone: "London Congestion Charge", occurredOn: "2026-12-02"}));
    assert.equal(cc.subject, "Ferro Autopay – Congestion Charge payment received");
    assert.ok(cc.text.includes("we're paying your Congestion Charge for Wed 2 Dec 2026 now. " +
      "We'll email you again once TfL confirms it."));
    const air = paidNotice(job({chargeType: "airport", zone: "Gatwick North", operator: "airport", occurredOn: "2026-12-02"}));
    assert.equal(air.subject, "Ferro Autopay – Airport drop-off payment received");
    assert.ok(air.text.includes("we're paying your drop-off charge for Wed 2 Dec 2026 now."));
    assert.ok(paidNotice(job({operator: null})).text.includes("we're paying the car park now."));
  });

  it("sends a full refund as the card, says why, and asks the driver to pay the operator", () => {
    // Nafiu, 4 Dec 2026: refunds in the receipt's style, without the desk's lines.
    const notice = refundedNotice(job({tariffBand: "Up to 2 hours", authorityReference: null}), "not_paid");
    assert.equal(notice.id, "pi_3SecretStripeId:refunded");
    assert.equal(notice.event, "refunded");
    assert.equal(notice.subject, "Ferro Autopay – Parking payment refunded");
    const r = notice.receipt as ReceiptData;
    assert.equal(r.stage, "refunded");
    assert.equal(r.refundReason, "not_paid");
    assert.equal(r.refundPence, 1175, "all of it, fees included");
    const text = receiptText(r, visa);
    assert.deepEqual(text.split("\n"), [
      "Ferro Autopay – Parking payment refunded",
      "REFUNDED",
      "",
      "We couldn't pay your parking at Westminster City Council on Tue 1 Dec 2026, so we've refunded you " +
        "in full, fees included. If you're still parked, please pay the car park yourself, so you don't get a fine.",
      "",
      "Vehicle: AB12 CDE",
      "Location: Bay 4412, Wardour St, Westminster W1",
      "Operator: Westminster City Council",
      "Parked: 13:30 – 15:30 (2 hrs)",
      "Paid at: 13:31 UK · 1 Dec 2026",
      "You paid: £11.75",
      "Refunded: £11.75",
      "Refunded to: Visa ending 4242",
      "Ferro order: FP-20261201-9993",
      "",
      "Questions? admin@ferromaps.com",
    ]);
    const html = receiptHtml(r, visa);
    for (const piece of ["REFUNDED", "Parking refund", "Refunded to", "Visa ending 4242", RECEIPT_COLORS.refundBadge]) {
      assert.ok(html.includes(piece), piece);
    }
    assert.ok(!html.includes("&#10003;"), "no tick on a refund");
    // The desk's lines (operator link, payment id, band, authority amount) never reach the driver.
    for (const body of [notice.subject ?? "", notice.text, html, text, JSON.stringify(r)]) {
      assert.doesNotMatch(body, /pi_|operator\.example|secret-path|Up to 2 hours|Authority amount|Band/);
    }
  });

  it("words each refund for why it went back", () => {
    const cc = refundedNotice(job({chargeType: "congestion", zone: "London Congestion Charge",
      occurredOn: "2026-12-02", operator: "congestion"}), "already_paid");
    assert.equal(cc.subject, "Ferro Autopay – Congestion Charge payment refunded");
    assert.ok(cc.text.includes("Your Congestion Charge for Wed 2 Dec 2026 was already paid, so we've refunded you " +
      "in full, fees included. There's nothing more to do."));
    const ccLate = refundedNotice(job({chargeType: "congestion", occurredOn: "2026-12-02"}), "not_paid");
    assert.ok(ccLate.text.includes("We couldn't pay your Congestion Charge for Wed 2 Dec 2026, so we've refunded you " +
      "in full, fees included. Please pay TfL yourself as soon as you can, so you don't get a penalty."));
    const air = refundedNotice(job({chargeType: "airport", zone: "Gatwick North", operator: "airport",
      occurredOn: "2026-12-02"}), "not_paid");
    assert.equal(air.subject, "Ferro Autopay – Airport drop-off payment refunded");
    assert.ok(air.text.includes("Please pay the airport yourself as soon as you can, so you don't get a penalty."));
    const stripe = refundedNotice(job(), "other");
    assert.ok(stripe.text.includes("Your payment has been refunded in full, fees included."));
    assert.ok(refundedNotice(job({operator: null}), "already_paid").text
      .includes("Your parking on Tue 1 Dec 2026 was already paid"));
  });

  it("leaves the Ferro fee row out when the payment had no Ferro fee (switch off)", () => {
    const noFee = {...sample, ferroFeePence: 0, totalPence: 1015};
    const lines = receiptText(noFee, visa).split("\n");
    assert.ok(lines.includes("Payment processing: £0.35"));
    assert.ok(lines.includes("Total paid: £10.15"));
    assert.equal(lines.some((l) => l.startsWith("Ferro fee")), false);
    assert.equal(receiptHtml(noFee, visa).includes("Ferro fee"), false);
    const part = receiptText({...noFee, stage: "part_refunded", refundPence: 80}, visa).split("\n");
    assert.equal(part[3], "Westminster City Council charged less than the price you paid, so we've refunded " +
      "the difference. Payment processing stays the same.");
  });

  it("sends a part refund as the card when the operator charged less", () => {
    const notice = refundedNotice(job({authorityChargedPence: 900, refundedPence: 80}), "charged_less");
    assert.equal(notice.id, "pi_3SecretStripeId:partial_refund");
    assert.equal(notice.subject, "Ferro Autopay – Part of your parking payment refunded");
    const r = notice.receipt as ReceiptData;
    assert.equal(r.stage, "part_refunded");
    const lines = receiptText(r, visa).split("\n");
    assert.equal(lines[1], "PART REFUNDED");
    assert.equal(lines[3], "Westminster City Council charged less than the price you paid, so we've refunded " +
      "the difference. The Ferro fee and payment processing stay the same.");
    assert.deepEqual(lines.slice(10, 15), [
      "You paid: £11.75",
      "Refunded: £0.80",
      "Refunded to: Visa ending 4242",
      "Operator reference: WM-5528173",
      "Ferro order: FP-20261201-9993",
    ]);
    assert.ok(receiptHtml(r, visa).includes("Part of your parking payment refunded") === false, "the card title is short");
    assert.ok(receiptHtml(r, visa).includes("Parking refund"));
    // Without a recorded amount, the difference between the price and what the operator charged.
    assert.equal(refundedNotice(job({authorityChargedPence: 900}), "charged_less").receipt?.refundPence, 80);
    const older = refundedNotice(job({stripeChargePence: 0, feePence: 160, driverAmountPence: 1140,
      authorityChargedPence: 900, operator: null}), "charged_less");
    assert.ok(older.text.includes("The car park charged less than the price you paid, so we've refunded the " +
      "difference. The Ferro fee stays the same."));
  });

  it("keeps the plain note for charges without a receipt", () => {
    const pcn = refundedNotice(job({chargeType: "pcn"}), "not_paid");
    assert.equal(pcn.receipt, undefined);
    assert.equal(pcn.subject, "Your Ferro Maps payment was refunded");
  });

  it("sends the refund card again from the desk's Email driver button, with why", () => {
    const data = {...job(), status: "already_paid", createdAt: undefined};
    const notice = deskEmailNotice("pi_3SecretStripeId", "req1", data as unknown as Record<string, unknown>);
    assert.equal(notice?.id, "pi_3SecretStripeId:desk:req1");
    assert.equal(notice?.event, "desk_refunded");
    assert.equal(notice?.receipt?.stage, "refunded");
    assert.equal(notice?.receipt?.refundReason, "already_paid");
    const failed = deskEmailNotice("pi_3SecretStripeId", "req2", {...data, status: "expired"});
    assert.equal(failed?.receipt?.refundReason, "not_paid");
  });

  it("reads a receipt back from the outbox and refuses a broken one", () => {
    assert.deepEqual(receiptFromDoc(JSON.parse(JSON.stringify(sample))), sample);
    const received = {...sample, stage: "received" as const};
    assert.deepEqual(receiptFromDoc(JSON.parse(JSON.stringify(received))), received);
    const older = JSON.parse(JSON.stringify(sample)) as Record<string, unknown>;
    delete older.stage;
    assert.equal(receiptFromDoc(older)?.stage, "confirmed", "receipts written before 3 Dec");
    const refund = refundedNotice(job(), "not_paid").receipt as ReceiptData;
    assert.deepEqual(receiptFromDoc(JSON.parse(JSON.stringify(refund))), refund);
    const part = refundedNotice(job({authorityChargedPence: 900}), "charged_less").receipt as ReceiptData;
    assert.deepEqual(receiptFromDoc(JSON.parse(JSON.stringify(part))), part);
    assert.equal(receiptFromDoc({...refund, refundPence: undefined}), null, "a refund needs its amount");
    assert.equal(receiptFromDoc({...refund, refundReason: "made up"})?.refundReason, "other");
    assert.equal(receiptFromDoc({...sample, kind: "pcn"}), null);
    assert.equal(receiptFromDoc({...sample, totalPence: "11.75"}), null);
    assert.equal(receiptFromDoc(null), null);
  });

  it("goes to the driver with the payments inbox copied privately and the logo inline", () => {
    const m = receiptMessage(sample, "ada@example.com", visa);
    assert.deepEqual(m.to, ["ada@example.com"]);
    assert.deepEqual(m.bcc, [PAYMENTS_EMAIL]);
    assert.equal(m.subject, "Ferro Autopay – Parking receipt");
    assert.ok(m.text.includes("Total paid: £11.75"));
    assert.equal(m.inline?.[0]?.cid, RECEIPT_LOGO_CID);
    assert.ok((m.inline?.[0]?.contentBase64.length ?? 0) > 1000);
    const noDriver = receiptMessage(sample, null, null);
    assert.deepEqual(noDriver.to, [PAYMENTS_EMAIL]);
    assert.equal(noDriver.bcc, undefined);

    const sg = sendgridMessage(m);
    assert.equal(sg.from.email, "admin@ferromaps.com");
    assert.deepEqual(sg.bcc, [PAYMENTS_EMAIL]);
    assert.equal(sg.attachments?.[0]?.disposition, "inline");
    assert.equal(sg.attachments?.[0]?.content_id, RECEIPT_LOGO_CID);
  });

  it("reaches SendGrid's API with the logo's content_id", () => {
    // What sgMail.send puts on the wire: a camelCase key inside attachments is not renamed.
    const message = receiptMessage(sample, "ada@example.com", visa);
    type Wire = {attachments: Record<string, unknown>[]};
    const body = Mail.create(sendgridMessage(message) as never).toJSON() as unknown as Wire;
    assert.deepEqual(Object.keys(body.attachments[0] ?? {}).sort(), ["content", "content_id", "disposition", "filename", "type"]);
    assert.equal(body.attachments[0]?.content_id, RECEIPT_LOGO_CID);
  });
});
