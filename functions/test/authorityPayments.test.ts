import assert from "node:assert/strict";
import {before, beforeEach, describe, it} from "node:test";
import {Timestamp} from "firebase-admin/firestore";
import {EXPECTED_STRIPE_ACCOUNT_ID} from "../src/parking/stripeClient";
import {refundIdempotencyKey} from "../src/parking/contract";
import {runParkingPaymentRequest, type ParkingStripe, type PaymentIntentShape} from "../src/parking/payments";
import {
  handleAuthorityAction,
  handleFundingBalance,
  handleFundingTopUp,
  expireDueAuthorityJobs,
} from "../src/parking/authorityDesk";
import {handleDriverEmailRequest} from "../src/parking/driverEmail";
import {handleStripeBalanceRequest} from "../src/parking/stripeBalance";
import {ensureAuthorityJob} from "../src/parking/authorityJobs";
import {deliverNotification, type EmailMessage} from "../src/parking/notices";
import {clearDb, testDb} from "./support";

const PROJECT = "demo-ferromaps-authority";
const PUBLISHABLE = "pk_test_example";

function shape(over: Partial<PaymentIntentShape> = {}): PaymentIntentShape {
  return {
    id: "pi_job1",
    client_secret: "pi_job1_secret",
    status: "requires_payment_method",
    amount: 610,
    currency: "gbp",
    customer: "cus_test",
    ...over,
  };
}

function mockStripe(payment: PaymentIntentShape) {
  const creates: {params: {transfer_data?: unknown; amount?: number}; options: {idempotencyKey: string}}[] = [];
  const refunds: {amount: number; key: string}[] = [];
  const stripe: ParkingStripe = {
    customers: {create: async () => ({id: "cus_test"})},
    paymentIntents: {
      create: async (params, options) => {
        creates.push({params, options});
        return {...payment, amount: params.amount ?? payment.amount};
      },
      retrieve: async (id) => ({...payment, id}),
      cancel: async (id) => ({...payment, id, status: "canceled"}),
    },
    ephemeralKeys: {create: async () => ({secret: "ek_test"})},
  };
  return {
    stripe,
    creates,
    refunds,
    refundClient: {
      refunds: {
        create: async (params: {amount: number}, options: {idempotencyKey: string}) => {
          refunds.push({amount: params.amount, key: options.idempotencyKey});
          return {id: "re_test"};
        },
      },
    },
  };
}

async function seed(balancePence: number, paused = false): Promise<void> {
  const db = testDb(PROJECT);
  await db.collection("places").doc("place-1").set({
    payMode: "inapp",
    operator: "RingGo",
    locationCode: "12345",
    name: "Yard",
    addr: "1 High Street, Leeds LS1 1AA",
    parkingPence: 450,
    paymentUrl: "https://www.myringgo.com/location/12345",
  });
  await db.doc("config/parkingPayments").set({
    enabled: true,
    testMode: true,
    stripeAccountId: EXPECTED_STRIPE_ACCOUNT_ID,
  });
  await db.doc("funding/state").set({
    balancePence,
    reservedPence: 0,
    spentTodayPence: 0,
    spentDay: "2026-11-15",
    dailyCapPence: 200_000,
    lowWaterPence: 10_000,
    paused,
    lowWaterAlerted: false,
    lowWaterGeneration: 0,
    pauseGeneration: 0,
  });
}

async function createParking(stripe: ParkingStripe, visitId = "visit-1"): Promise<void> {
  const db = testDb(PROJECT);
  const ref = db.collection("parkingPaymentRequests").doc(`req-${visitId}`);
  await ref.set({
    uid: "alice", v: 1, action: "create", placeId: "place-1", visitId, operator: "RingGo",
    plate: "AB12 CDE", platform: "ios", appVersion: "1.4.0", status: "pending",
    createdAt: Timestamp.now(),
  });
  await runParkingPaymentRequest(db, stripe, ref, PUBLISHABLE);
}

describe("authority payments", () => {
  before(() => {
    testDb(PROJECT);
  });

  beforeEach(async () => {
    await clearDb(testDb(PROJECT));
  });

  it("refuses a new parking payment while funding is paused and refuses a road charge", async () => {
    const db = testDb(PROJECT);
    await seed(100_000, true);
    const mocked = mockStripe(shape());
    await createParking(mocked.stripe);
    const refused = (await db.collection("parkingPaymentRequests").doc("req-visit-1").get()).data();
    assert.equal(refused?.status, "error");
    assert.equal(refused?.errorCode, "failed-precondition");
    assert.equal(mocked.creates.length, 0);

    const ref = db.collection("parkingPaymentRequests").doc("req-ulez");
    await ref.set({
      uid: "alice", v: 1, action: "create", chargeType: "ulez", plate: "AB12CDE",
      platform: "ios", appVersion: "1.4.0", status: "pending", createdAt: Timestamp.now(),
      authorityPence: 1250, zone: "London ULEZ", occurredOn: "2026-11-15",
      paymentUrl: "https://tfl.gov.uk/modes/driving/pay-to-drive-in-london",
      deadlineAt: Timestamp.fromMillis(Date.now() + 48 * 60 * 60 * 1000),
      reference: "ULEZ-1",
    });
    await runParkingPaymentRequest(db, mocked.stripe, ref, PUBLISHABLE);
    const held = (await ref.get()).data();
    assert.equal(held?.status, "error");
    assert.equal(held?.errorCode, "failed-precondition");
    assert.equal(held?.plate, undefined);
    assert.equal(mocked.creates.length, 0);
    assert.equal((await db.collection("parkingPayments").get()).size, 0);
  });

  it("reserves once when the job fits, and a second success does not reserve again", async () => {
    const db = testDb(PROJECT);
    await seed(100_000, false);
    const payment = shape();
    const mocked = mockStripe(payment);
    await createParking(mocked.stripe);
    payment.status = "succeeded";
    const confirm = db.collection("parkingPaymentRequests").doc("pi_job1_confirm");
    await confirm.set({
      v: 1, action: "confirm", status: "pending", createdAt: Timestamp.now(), uid: "alice",
      paymentId: "pi_job1", paymentIntentId: "pi_job1", originalRequestId: "req-visit-1",
    });
    await runParkingPaymentRequest(db, mocked.stripe, confirm, PUBLISHABLE);
    await ensureAuthorityJob(db, "pi_job1");

    const job = (await db.collection("authorityPayments").doc("pi_job1").get()).data();
    assert.equal(job?.status, "open");
    assert.equal(job?.plate, "AB12CDE");
    assert.equal(job?.authorityPence, 450);
    assert.equal(job?.feePence, 167);
    assert.equal(job?.stripeChargePence, 7);
    assert.equal(job?.zone, "Yard");
    assert.equal(job?.address, "1 High Street, Leeds LS1 1AA");
    assert.equal(job?.paymentUrl, "https://www.myringgo.com/location/12345");
    assert.equal(JSON.stringify(job).includes("4111"), false);
    const paymentDoc = (await db.collection("parkingPayments").doc("pi_job1").get()).data();
    assert.equal(paymentDoc?.status, "paid");
    assert.equal(paymentDoc?.authorityStatus, "open");
    assert.equal(JSON.stringify(paymentDoc).includes("AB12CDE"), false);
    const state = (await db.doc("funding/state").get()).data();
    assert.equal(state?.reservedPence, 450);
    assert.equal(state?.balancePence, 100_000);
    const ledger = await db.collection("fundingLedger").get();
    assert.deepEqual(ledger.docs.map((doc) => doc.id), ["reserve:pi_job1"]);
    const slack = await db.collection("paymentNotifications").doc("pi_job1:job").get();
    assert.equal(slack.get("channel"), "slack");
    assert.equal(String(slack.get("text")).includes("AB12CDE"), true);
    assert.equal(String(slack.get("text")).includes("https://www.myringgo.com/location/12345"), true);
    assert.match(String(slack.get("text")), /includes £1\.60 Ferro fee and £0\.07 Stripe charge/);
  });

  it("queues a job that does not fit, pauses, then opens it after a top-up", async () => {
    const db = testDb(PROJECT);
    await seed(100, false);
    const payment = shape();
    const mocked = mockStripe(payment);
    await createParking(mocked.stripe);
    payment.status = "succeeded";
    const confirm = db.collection("parkingPaymentRequests").doc("pi_job1_confirm");
    await confirm.set({
      v: 1, action: "confirm", status: "pending", createdAt: Timestamp.now(), uid: "alice",
      paymentId: "pi_job1", paymentIntentId: "pi_job1", originalRequestId: "req-visit-1",
    });
    await runParkingPaymentRequest(db, mocked.stripe, confirm, PUBLISHABLE);
    assert.equal((await db.collection("authorityPayments").doc("pi_job1").get()).get("status"), "queued");
    assert.equal((await db.doc("funding/state").get()).get("paused"), true);
    assert.equal((await db.collection("paymentNotifications").doc("funding:paused:1").get()).exists, true);

    const topup = db.collection("fundingTopUpRequests").doc("top-1");
    await topup.set({
      requestedBy: "admin",
      amountPence: 50_000,
      note: "funding card top-up",
      status: "pending",
      createdAt: Timestamp.now(),
    });
    await handleFundingTopUp(db, topup);
    await handleFundingTopUp(db, topup);
    assert.equal((await topup.get()).get("status"), "done");
    assert.equal((await db.collection("authorityPayments").doc("pi_job1").get()).get("status"), "open");
    assert.equal((await db.doc("funding/state").get()).get("balancePence"), 50_100);
    assert.equal((await db.doc("funding/state").get()).get("reservedPence"), 450);
    assert.equal((await db.doc("funding/state").get()).get("paused"), false);
    const topups = await db.collection("fundingLedger").where("kind", "==", "topup").get();
    assert.equal(topups.size, 1);
  });

  it("refunds the difference on a cheaper authority charge and the whole payment on failure", async () => {
    const db = testDb(PROJECT);
    await seed(100_000, false);
    const payment = shape();
    const mocked = mockStripe(payment);
    await createParking(mocked.stripe);
    payment.status = "succeeded";
    const confirm = db.collection("parkingPaymentRequests").doc("pi_job1_confirm");
    await confirm.set({
      v: 1, action: "confirm", status: "pending", createdAt: Timestamp.now(), uid: "alice",
      paymentId: "pi_job1", paymentIntentId: "pi_job1", originalRequestId: "req-visit-1",
    });
    await runParkingPaymentRequest(db, mocked.stripe, confirm, PUBLISHABLE);

    const fulfill = db.collection("authorityPaymentActionRequests").doc("act-1");
    await fulfill.set({
      requestedBy: "admin",
      paymentIntentId: "pi_job1",
      action: "fulfill",
      authorityReference: "RG-100",
      authorityChargedPence: 400,
      status: "pending",
    });
    await handleAuthorityAction(db, mocked.refundClient, fulfill);
    await handleAuthorityAction(db, mocked.refundClient, fulfill);
    assert.equal((await fulfill.get()).get("status"), "done");
    assert.equal((await db.collection("authorityPayments").doc("pi_job1").get()).get("status"), "fulfilled");
    assert.equal((await db.collection("parkingPayments").doc("pi_job1").get()).get("status"), "partially_refunded");
    assert.deepEqual(mocked.refunds, [{amount: 50, key: refundIdempotencyKey("pi_job1")}]);
    // Charged less: the receipt shows what the operator charged, and the total less the 50 that went back.
    const receipt = (await db.collection("paymentNotifications").doc("pi_job1:fulfilled").get()).get("receipt");
    assert.equal(receipt.chargePence, 400);
    assert.equal(receipt.totalPence, receipt.chargePence + receipt.processingPence + receipt.ferroFeePence);
    // The difference goes back as the refund card, marked PART REFUNDED.
    const partial = (await db.collection("paymentNotifications").doc("pi_job1:partial_refund").get()).data();
    assert.equal(partial?.receipt?.stage, "part_refunded");
    assert.equal(partial?.receipt?.refundReason, "charged_less");
    assert.equal(partial?.receipt?.refundPence, 50);
    assert.match(String(partial?.text), /Refunded: £0\.50/);
    const state = (await db.doc("funding/state").get()).data();
    assert.equal(state?.balancePence, 99_600);
    assert.equal(state?.reservedPence, 0);
    assert.equal(state?.spentTodayPence, 400);

    await db.collection("authorityPayments").doc("pi_job2").set({
      v: 1, paymentIntentId: "pi_job2", uid: "alice", status: "open", authorityPence: 200,
      feePence: 160, driverAmountPence: 360, chargeType: "pcn", plate: "AB12CDE",
      occurredOn: "2026-11-15", zone: "Camden", paymentUrl: "https://example.com/pay",
      createdAt: Timestamp.now(),
    });
    await db.collection("parkingPayments").doc("pi_job2").set({
      status: "paid", amount: 360, uid: "alice", paymentIntentId: "pi_job2", currency: "gbp",
    });
    await db.collection("fundingLedger").doc("reserve:pi_job2").set({
      kind: "reserve", amountPence: 200, paymentIntentId: "pi_job2",
    });
    await db.doc("funding/state").update({reservedPence: 200, balancePence: 99_600});
    const fail = db.collection("authorityPaymentActionRequests").doc("act-2");
    await fail.set({
      requestedBy: "admin", paymentIntentId: "pi_job2", action: "already_paid", status: "pending",
    });
    await handleAuthorityAction(db, mocked.refundClient, fail);
    assert.equal((await db.collection("authorityPayments").doc("pi_job2").get()).get("status"), "already_paid");
    assert.equal((await db.collection("parkingPayments").doc("pi_job2").get()).get("status"), "refunded");
    assert.equal(mocked.refunds[1]?.amount, 360);
    assert.equal(mocked.refunds[1]?.key, "refund:pi_job2");
    assert.equal((await db.doc("funding/state").get()).get("reservedPence"), 0);
  });

  it("refunds a queued job at the earlier deadline and does not reserve it", async () => {
    const db = testDb(PROJECT);
    const now = Date.parse("2026-11-15T12:00:00Z");
    await db.collection("authorityPayments").doc("pi_due").set({
      v: 1,
      paymentIntentId: "pi_due",
      uid: "alice",
      status: "queued",
      authorityPence: 700,
      feePence: 160,
      driverAmountPence: 860,
      chargeType: "congestion",
      plate: "AB12CDE",
      occurredOn: "2026-11-15",
      zone: "Congestion",
      paymentUrl: "https://tfl.gov.uk/modes/driving/congestion-charge",
      createdAt: Timestamp.fromMillis(now - 60 * 60 * 1000),
      refundAfter: Timestamp.fromMillis(now - 1000),
    });
    await db.collection("parkingPayments").doc("pi_due").set({
      status: "paid", amount: 860, uid: "alice", paymentIntentId: "pi_due", currency: "gbp",
      authorityPence: 700, feePence: 160,
    });
    await db.doc("funding/state").set({
      balancePence: 0, reservedPence: 0, spentTodayPence: 0, spentDay: "2026-11-15",
      dailyCapPence: 200_000, lowWaterPence: 10_000, paused: true,
      lowWaterAlerted: false, lowWaterGeneration: 0, pauseGeneration: 1,
    });
    const mocked = mockStripe(shape({id: "pi_due", amount: 860}));
    await expireDueAuthorityJobs(db, mocked.refundClient, now);
    assert.equal((await db.collection("authorityPayments").doc("pi_due").get()).get("status"), "expired");
    assert.equal((await db.collection("parkingPayments").doc("pi_due").get()).get("status"), "refunded");
    assert.equal(mocked.refunds[0]?.amount, 860);
    assert.equal(mocked.refunds[0]?.key, "refund:pi_due");
    assert.equal((await db.collection("fundingLedger").doc("reserve:pi_due").get()).exists, false);
    await expireDueAuthorityJobs(db, mocked.refundClient, now);
    assert.equal(mocked.refunds.length, 1);
  });

  it("sends an outbox notice once", async () => {
    const db = testDb(PROJECT);
    await db.collection("paymentNotifications").doc("pi_job1:paid").set({
      channel: "email",
      event: "paid",
      subject: "Your Ferro Maps payment",
      text: "Plate: AB12CDE",
      uid: "alice",
      status: "pending",
    });
    const sent: string[] = [];
    const deps = {
      sendEmail: async (input: {to: string[]}) => {
        sent.push(input.to.join(","));
      },
      postSlack: async () => undefined,
      emailForUid: async () => "ada@example.com",
    };
    await deliverNotification(db, "pi_job1:paid", deps);
    await deliverNotification(db, "pi_job1:paid", deps);
    assert.deepEqual(sent, ["ada@example.com,pay@ferromaps.com"]);
    assert.equal((await db.collection("paymentNotifications").doc("pi_job1:paid").get()).get("status"), "sent");
  });

  async function paidJob(balancePence: number): Promise<void> {
    const db = testDb(PROJECT);
    await seed(balancePence, false);
    const payment = shape();
    const mocked = mockStripe(payment);
    await createParking(mocked.stripe);
    payment.status = "succeeded";
    const confirm = db.collection("parkingPaymentRequests").doc("pi_job1_confirm");
    await confirm.set({
      v: 1, action: "confirm", status: "pending", createdAt: Timestamp.now(), uid: "alice",
      paymentId: "pi_job1", paymentIntentId: "pi_job1", originalRequestId: "req-visit-1",
    });
    await runParkingPaymentRequest(db, mocked.stripe, confirm, PUBLISHABLE);
  }

  it("sends the Ferro Autopay receipt once the operator payment is done", async () => {
    const db = testDb(PROJECT);
    await paidJob(100_000);
    const mocked = mockStripe(shape());
    const fulfill = db.collection("authorityPaymentActionRequests").doc("act-receipt");
    await fulfill.set({
      requestedBy: "admin", paymentIntentId: "pi_job1", action: "fulfill",
      authorityReference: "RG-200", status: "pending",
    });
    await handleAuthorityAction(db, mocked.refundClient, fulfill);
    const outbox = (await db.collection("paymentNotifications").doc("pi_job1:fulfilled").get()).data();
    assert.equal(outbox?.subject, "Ferro Autopay – Parking receipt");
    assert.equal(outbox?.receipt?.kind, "parking");
    assert.equal(outbox?.receipt?.operatorReference, "RG-200");
    assert.match(outbox?.receipt?.orderRef, /^FP-\d{8}-\d{4}$/);
    // Paid in full at the operator: nothing is refunded, so the total is everything the driver paid.
    const r = outbox?.receipt;
    assert.ok(r.totalPence > 0, `total paid ${r.totalPence}`);
    assert.equal(r.totalPence, r.chargePence + r.processingPence + r.ferroFeePence);

    const sent: EmailMessage[] = [];
    const deps = {
      sendEmail: async (message: EmailMessage) => {
        sent.push(message);
      },
      postSlack: async () => undefined,
      emailForUid: async () => "ada@example.com",
      cardForPayment: async () => ({brand: "visa", last4: "4242"}),
    };
    await deliverNotification(db, "pi_job1:fulfilled", deps);
    await deliverNotification(db, "pi_job1:fulfilled", deps);
    assert.equal(sent.length, 1, "sent once");
    const mail = sent[0];
    assert.deepEqual(mail?.to, ["ada@example.com"]);
    assert.deepEqual(mail?.bcc, ["pay@ferromaps.com"]);
    assert.equal(mail?.subject, "Ferro Autopay – Parking receipt");
    assert.ok(mail?.html.includes("Visa ending 4242"));
    assert.ok(mail?.html.includes("RG-200"));
    assert.ok(mail?.text.includes("Paid with: Visa ending 4242"));
    assert.equal(mail?.inline?.[0]?.cid, "ferro-logo");
    for (const body of [mail?.html ?? "", mail?.text ?? ""]) {
      assert.ok(!body.includes("pi_job1"), "no Stripe id in the receipt");
      assert.ok(!body.includes("example.com/pay"), "no operator payment link");
    }
  });

  it("the desk's Email driver button sends the receipt again for a paid order", async () => {
    const db = testDb(PROJECT);
    await paidJob(100_000);
    const mocked = mockStripe(shape());
    const fulfill = db.collection("authorityPaymentActionRequests").doc("act-desk-receipt");
    await fulfill.set({
      requestedBy: "admin", paymentIntentId: "pi_job1", action: "fulfill",
      authorityReference: "RG-300", status: "pending",
    });
    await handleAuthorityAction(db, mocked.refundClient, fulfill);

    const press = db.collection("driverEmailRequests").doc("e-receipt");
    await press.set({requestedBy: "admin", paymentIntentId: "pi_job1", status: "pending", createdAt: Timestamp.now()});
    await handleDriverEmailRequest(db, press, Date.now() + 120_000);
    assert.equal((await press.get()).get("status"), "done");
    const outbox = (await db.collection("paymentNotifications").doc("pi_job1:desk:e-receipt").get()).data();
    assert.equal(outbox?.event, "desk_fulfilled");
    assert.equal(outbox?.subject, "Ferro Autopay – Parking receipt");
    assert.equal(outbox?.receipt?.operatorReference, "RG-300");
    const first = (await db.collection("paymentNotifications").doc("pi_job1:fulfilled").get()).data();
    assert.equal(outbox?.receipt?.orderRef, first?.receipt?.orderRef, "the same Ferro order number as the first receipt");

    const sent: EmailMessage[] = [];
    await deliverNotification(db, "pi_job1:desk:e-receipt", {
      sendEmail: async (message: EmailMessage) => {
        sent.push(message);
      },
      postSlack: async () => undefined,
      emailForUid: async () => "ada@example.com",
      cardForPayment: async () => ({brand: "visa", last4: "4242"}),
    });
    assert.equal(sent.length, 1);
    assert.equal(sent[0]?.subject, "Ferro Autopay – Parking receipt");
    assert.deepEqual(sent[0]?.to, ["ada@example.com"]);
    assert.ok(sent[0]?.html.includes("RG-300"));
    assert.equal(sent[0]?.inline?.[0]?.cid, "ferro-logo");
  });

  it("still sends the receipt when the card can't be read", async () => {
    const db = testDb(PROJECT);
    await db.collection("paymentNotifications").doc("pi_job9:fulfilled").set({
      channel: "email", event: "fulfilled", subject: "Ferro Autopay – Parking receipt", text: "x",
      uid: "alice", paymentIntentId: "pi_job9", status: "pending",
      receipt: {
        kind: "parking", plate: "AB12CDE", location: "Wardour St", operator: null, day: "2026-12-01",
        startMs: null, endMs: null, durationMinutes: null, paidAtMs: Date.parse("2026-12-01T13:31:00Z"),
        chargePence: 980, processingPence: 35, ferroFeePence: 160, totalPence: 1175,
        operatorReference: null, orderRef: "FP-20261201-0042",
      },
    });
    const sent: EmailMessage[] = [];
    await deliverNotification(db, "pi_job9:fulfilled", {
      sendEmail: async (message: EmailMessage) => {
        sent.push(message);
      },
      postSlack: async () => undefined,
      emailForUid: async () => "ada@example.com",
      cardForPayment: async () => {
        throw new Error("stripe down");
      },
    });
    assert.equal(sent.length, 1);
    assert.ok(!sent[0]?.text.includes("Paid with"));
    assert.equal((await db.collection("paymentNotifications").doc("pi_job9:fulfilled").get()).get("status"), "sent");
  });

  it("moves the balance to the bank figure once, records the change, and opens a queued job", async () => {
    const db = testDb(PROJECT);
    await paidJob(100);
    assert.equal((await db.collection("authorityPayments").doc("pi_job1").get()).get("status"), "queued");

    const up = db.collection("fundingBalanceRequests").doc("bal-1");
    await up.set({
      requestedBy: "admin", requestedByEmail: "desk@ferromaps.com", balancePence: 50_000,
      note: "bank check", status: "pending", createdAt: Timestamp.now(),
    });
    await handleFundingBalance(db, up);
    await handleFundingBalance(db, up);
    const done = (await up.get()).data();
    assert.equal(done?.status, "done");
    assert.equal(done?.previousBalancePence, 100);
    assert.equal(done?.changePence, 49_900);
    const adjust = await db.collection("fundingLedger").doc("adjust:bal-1").get();
    assert.equal(adjust.get("kind"), "adjust_up");
    assert.equal(adjust.get("amountPence"), 49_900);
    assert.equal((await db.collection("authorityPayments").doc("pi_job1").get()).get("status"), "open");
    let state = (await db.doc("funding/state").get()).data();
    assert.equal(state?.balancePence, 50_000);
    assert.equal(state?.reservedPence, 450);
    assert.equal(state?.paused, false);

    const down = db.collection("fundingBalanceRequests").doc("bal-2");
    await down.set({requestedBy: "admin", balancePence: 20_000, status: "pending", createdAt: Timestamp.now()});
    await handleFundingBalance(db, down);
    assert.equal((await db.collection("fundingLedger").doc("adjust:bal-2").get()).get("kind"), "adjust_down");
    assert.equal((await down.get()).get("changePence"), -30_000);
    state = (await db.doc("funding/state").get()).data();
    assert.equal(state?.balancePence, 20_000);
    assert.equal(state?.reservedPence, 450);

    const same = db.collection("fundingBalanceRequests").doc("bal-3");
    await same.set({requestedBy: "admin", balancePence: 20_000, status: "pending", createdAt: Timestamp.now()});
    await handleFundingBalance(db, same);
    assert.equal((await same.get()).get("changePence"), 0);
    assert.equal((await db.collection("fundingLedger").doc("adjust:bal-3").get()).exists, false);

    const bad = db.collection("fundingBalanceRequests").doc("bal-4");
    await bad.set({requestedBy: "admin", balancePence: -5, status: "pending", createdAt: Timestamp.now()});
    await handleFundingBalance(db, bad);
    assert.equal((await bad.get()).get("status"), "error");
    assert.equal((await db.doc("funding/state").get()).get("balancePence"), 20_000);
  });

  it("emails the driver where the order is, at most once a minute", async () => {
    const db = testDb(PROJECT);
    await paidJob(100_000);
    const now = Date.now();
    const first = db.collection("driverEmailRequests").doc("e-1");
    await first.set({requestedBy: "admin", paymentIntentId: "pi_job1", status: "pending", createdAt: Timestamp.now()});
    await handleDriverEmailRequest(db, first, now);
    await handleDriverEmailRequest(db, first, now);
    assert.equal((await first.get()).get("status"), "done");
    const mail = (await db.collection("paymentNotifications").doc("pi_job1:desk:e-1").get()).data();
    assert.equal(mail?.channel, "email");
    assert.equal(mail?.event, "desk_paid");
    assert.equal(mail?.uid, "alice");
    assert.equal(mail?.subject, "Ferro Autopay – Parking payment received");
    assert.equal(mail?.receipt?.stage, "received");
    assert.doesNotMatch(JSON.stringify(mail), /We've taken|Pay: https|Payment: pi_/);
    assert.equal(mail?.status, "pending");
    let job = (await db.collection("authorityPayments").doc("pi_job1").get()).data();
    assert.equal(job?.driverEmailCount, 1);

    const again = db.collection("driverEmailRequests").doc("e-2");
    await again.set({requestedBy: "admin", paymentIntentId: "pi_job1", status: "pending", createdAt: Timestamp.now()});
    await handleDriverEmailRequest(db, again, now + 10_000);
    assert.equal((await again.get()).get("status"), "error");
    assert.equal((await db.collection("paymentNotifications").doc("pi_job1:desk:e-2").get()).exists, false);

    const later = db.collection("driverEmailRequests").doc("e-3");
    await later.set({requestedBy: "admin", paymentIntentId: "pi_job1", status: "pending", createdAt: Timestamp.now()});
    await handleDriverEmailRequest(db, later, now + 61_000);
    assert.equal((await later.get()).get("status"), "done");
    job = (await db.collection("authorityPayments").doc("pi_job1").get()).data();
    assert.equal(job?.driverEmailCount, 2);

    const missing = db.collection("driverEmailRequests").doc("e-4");
    await missing.set({requestedBy: "admin", paymentIntentId: "pi_nope", status: "pending", createdAt: Timestamp.now()});
    await handleDriverEmailRequest(db, missing, now);
    assert.equal((await missing.get()).get("error"), "We couldn't find this order.");
  });

  it("keeps Ferro's Stripe balance in pence and reuses a read under 30 seconds old", async () => {
    const db = testDb(PROJECT);
    let reads = 0;
    const read = async () => {
      reads += 1;
      return {
        livemode: true,
        available: [{amount: 12_345, currency: "gbp"}, {amount: 99, currency: "eur"}],
        pending: [{amount: -200, currency: "gbp"}, {amount: 700, currency: "gbp"}],
      };
    };
    const now = Date.now();
    const first = db.collection("stripeBalanceRequests").doc("s-1");
    await first.set({requestedBy: "admin", status: "pending", createdAt: Timestamp.now()});
    await handleStripeBalanceRequest(db, first, read, now);
    const stored = (await db.doc("funding/stripe").get()).data();
    assert.equal(stored?.availablePence, 12_345);
    assert.equal(stored?.pendingPence, 500);
    assert.equal(stored?.livemode, true);
    assert.equal((await first.get()).get("status"), "done");

    const soon = db.collection("stripeBalanceRequests").doc("s-2");
    await soon.set({requestedBy: "admin", status: "pending", createdAt: Timestamp.now()});
    await handleStripeBalanceRequest(db, soon, read, now + 5_000);
    assert.equal(reads, 1);
    assert.equal((await soon.get()).get("status"), "done");

    const broken = db.collection("stripeBalanceRequests").doc("s-3");
    await broken.set({requestedBy: "admin", status: "pending", createdAt: Timestamp.now()});
    await handleStripeBalanceRequest(db, broken, async () => {
      throw new Error("network");
    }, now + 60_000);
    assert.equal((await broken.get()).get("status"), "error");
    assert.equal((await broken.get()).get("error"), "We couldn't read the Stripe balance.");
    assert.equal((await db.doc("funding/stripe").get()).get("availablePence"), 12_345);
  });
});
