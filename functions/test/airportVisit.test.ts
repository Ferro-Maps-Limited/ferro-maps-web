import assert from "node:assert/strict";
import {after, before, beforeEach, describe, it} from "node:test";
import {Timestamp} from "firebase-admin/firestore";
import {airportVisitDay, airportVisitId} from "../src/parking/airportVisit";
import {ParkingPaymentError, serviceFeePence} from "../src/parking/contract";
import {runParkingPaymentRequest, type ParkingStripe, type PaymentIntentShape} from "../src/parking/payments";
import {PRIVATE_PARKING_CELLS, pricingClock} from "../src/parking/sheetPricing";
import {EXPECTED_STRIPE_ACCOUNT_ID} from "../src/parking/stripeClient";
import {clearDb, testDb} from "./support";

const PROJECT = "demo-ferromaps-airport";
const PUBLISHABLE = "pk_test_example";
const ms = (iso: string): number => Date.parse(iso);
const REF = "3f2c9a1e-5b7d-4c11-9e2a-0d6f4b8c1a77";

function refusal(fn: () => unknown): string {
  try {
    fn();
  } catch (err) {
    if (err instanceof ParkingPaymentError) return err.errorCode;
    throw err;
  }
  return "none";
}

describe("airport visit days and deadlines", () => {
  it("takes today's and yesterday's visits until midnight the day after", () => {
    const now = ms("2026-12-02T10:00:00Z");
    assert.deepEqual(airportVisitDay(now, "2026-12-02"), {deadlineDay: "2026-12-03", deadlineAtMs: ms("2026-12-04T00:00:00Z")});
    assert.deepEqual(airportVisitDay(now, "2026-12-01"), {deadlineDay: "2026-12-02", deadlineAtMs: ms("2026-12-03T00:00:00Z")});
    assert.equal(refusal(() => airportVisitDay(now, "2026-11-30")), "past-deadline");
    assert.equal(refusal(() => airportVisitDay(now, "2026-12-03")), "invalid-argument");
    assert.equal(refusal(() => airportVisitDay(now, "2026-02-30")), "invalid-argument");
    // London time decides the day: 23:30 UTC in summer is already the next day there.
    assert.equal(refusal(() => airportVisitDay(ms("2026-06-02T23:30:00Z"), "2026-06-01")), "past-deadline");
    assert.equal(airportVisitDay(ms("2026-06-02T22:30:00Z"), "2026-06-01").deadlineDay, "2026-06-02");
  });

  it("gives each visit its own id and keeps the registration out of it", () => {
    const id = airportVisitId("FERRO-AIR-0400", "2026-12-02", "AB12CDE", REF);
    assert.match(id, /^air_[0-9a-f]{32}$/);
    assert.equal(id, airportVisitId("FERRO-AIR-0400", "2026-12-02", "AB12CDE", REF));
    assert.notEqual(id, airportVisitId("FERRO-AIR-0400", "2026-12-02", "AB12CDE", "another-visit-1"));
  });
});

describe("paying an airport drop-off through Ferro", () => {
  before(() => {
    testDb(PROJECT);
  });

  beforeEach(async () => {
    await clearDb(testDb(PROJECT));
    pricingClock.nowMs = () => ms("2026-12-02T10:00:00Z");
  });

  after(async () => {
    pricingClock.nowMs = () => Date.now();
    await clearDb(testDb(PROJECT));
  });

  // One count for the whole file, so every payment gets its own id.
  let n = 0;

  function echoingStripe() {
    const creates: {amount?: number; metadata?: Record<string, string>}[] = [];
    const stripe: ParkingStripe = {
      customers: {create: async () => ({id: "cus_test"})},
      paymentIntents: {
        create: async (params) => {
          creates.push(params as {amount?: number});
          n += 1;
          const pi: PaymentIntentShape = {id: `pi_air${n}`, client_secret: `pi_air${n}_secret`, status: "requires_payment_method",
            amount: params.amount ?? 0, currency: "gbp", customer: "cus_test"};
          return pi;
        },
        retrieve: async (id) => ({id, client_secret: `${id}_secret`, status: "requires_payment_method", amount: 1200 + serviceFeePence(1200),
          currency: "gbp", customer: "cus_test"}),
        cancel: async (id) => ({id, client_secret: `${id}_secret`, status: "canceled", amount: 1200 + serviceFeePence(1200),
          currency: "gbp", customer: "cus_test"}),
      },
      ephemeralKeys: {create: async () => ({secret: "ek_test"})},
    };
    return {stripe, creates};
  }

  async function seed(opts: {on?: unknown} = {on: true}): Promise<void> {
    const db = testDb(PROJECT);
    await db.doc("config/parkingPayments").set({enabled: true, testMode: true, stripeAccountId: EXPECTED_STRIPE_ACCOUNT_ID});
    await db.doc("config/payments").set(opts.on === undefined ? {} : {airportVisits: opts.on});
    await db.collection(PRIVATE_PARKING_CELLS).doc("gcpsvd").set({
      v: 1,
      cell: "gcpsvd",
      places: [
        {id: "FERRO-AIR-0400", n: "Gatwick North Terminal Forecourt Drop-off Zone", p: [51.16, -0.18], s: 1,
          vt: {b: [10, 1000], i: [1, 100], m: 30, c: 3000}, locationCode: "LGW-N-DROPOFF",
          src: "https://www.gatwickairport.com/transport-options/drop-off.html"},
        {id: "FERRO-AIR-0004", n: "Heathrow Terminal 5 Drop-Off Zone", p: [51.47, -0.49], s: 1, vt: {e: 700},
          src: "https://www.heathrow.com/transport-and-directions/terminal-drop-off-charge"},
        {id: "FERRO-LON-0001", n: "Station car park", p: [51.5, -0.1], s: 1, fee: 300, feeUnit: "hour"},
      ],
    });
  }

  async function pay(placeId: string, extra: Record<string, unknown> = {}, stripe = echoingStripe()) {
    const db = testDb(PROJECT);
    const id = `req-${Math.random().toString(36).slice(2)}`;
    const ref = db.collection("parkingPaymentRequests").doc(id);
    await ref.set({
      uid: "alice", v: 1, action: "create", chargeType: "airport", plate: "AB12 CDE", platform: "ios",
      appVersion: "1.3.1", status: "pending", createdAt: Timestamp.now(), cellId: "gcpsvd", placeId,
      occurredOn: "2026-12-02", visitRef: REF, ...extra,
    });
    await runParkingPaymentRequest(db, stripe.stripe, ref, PUBLISHABLE);
    const request = (await ref.get()).data();
    const pid = request?.paymentIntentId as string | undefined;
    const payment = pid ? (await db.collection("parkingPayments").doc(pid).get()).data() : undefined;
    return {request, payment, creates: stripe.creates};
  }

  it("stays off until config/payments.airportVisits is exactly true", async () => {
    for (const on of [undefined, "true", 1]) {
      await clearDb(testDb(PROJECT));
      await seed({on});
      const {request, creates} = await pay("FERRO-AIR-0400", {minutes: 12});
      assert.equal(request?.errorCode, "failed-precondition", JSON.stringify(request));
      assert.equal(creates.length, 0);
    }
  });

  it("prices the minutes from the zone's tariff and records the airport's deadline", async () => {
    await seed();
    const {request, payment, creates} = await pay("FERRO-AIR-0400", {minutes: 12});
    assert.equal(request?.status, "done", JSON.stringify(request));
    assert.equal(creates[0].amount, 1200 + serviceFeePence(1200));
    assert.equal(creates[0].metadata?.chargeType, "airport");
    assert.equal(payment?.chargeType, "airport");
    assert.equal(payment?.authorityPence, 1200);
    assert.equal(payment?.durationMinutes, 12);
    assert.equal(payment?.locationCode, "LGW-N-DROPOFF");
    assert.equal(payment?.zone, "Gatwick North Terminal Forecourt Drop-off Zone");
    assert.equal(payment?.placeId, "FERRO-AIR-0400");
    assert.equal(payment?.occurredOn, "2026-12-02");
    assert.equal((payment?.deadlineAt as Timestamp).toMillis(), ms("2026-12-04T00:00:00Z"));
    assert.match(String(payment?.paymentUrl), /^https:\/\/www\.gatwickairport\.com\//);
    assert.match(String(payment?.visitId), /^air_/);
    assert.equal(payment?.roadChargeId, undefined);
    assert.ok(!JSON.stringify(payment).includes("AB12"), "no plate on the payment");
  });

  it("charges an entry zone its one price whatever the minutes, and caps the per-minute price", async () => {
    await seed();
    const entry = await pay("FERRO-AIR-0004");
    assert.equal(entry.payment?.authorityPence, 700);
    assert.equal(entry.payment?.durationMinutes, undefined);
    const withMinutes = await pay("FERRO-AIR-0004", {minutes: 25, visitRef: "second-visit-01"});
    assert.equal(withMinutes.payment?.authorityPence, 700);
    const longest = await pay("FERRO-AIR-0400", {minutes: 30, visitRef: "third-visit-001"});
    assert.equal(longest.payment?.authorityPence, 3000);
  });

  it("takes yesterday's visit and refuses older, future and unpriced ones", async () => {
    await seed();
    const yesterday = await pay("FERRO-AIR-0400", {minutes: 5, occurredOn: "2026-12-01"});
    assert.equal(yesterday.payment?.authorityPence, 1000);
    assert.equal((yesterday.payment?.deadlineAt as Timestamp).toMillis(), ms("2026-12-03T00:00:00Z"));
    assert.equal((await pay("FERRO-AIR-0400", {minutes: 5, occurredOn: "2026-11-30"})).request?.errorCode, "past-deadline");
    assert.equal((await pay("FERRO-AIR-0400", {minutes: 5, occurredOn: "2026-12-03"})).request?.errorCode, "invalid-argument");
    assert.equal((await pay("FERRO-AIR-0400")).request?.errorCode, "duration-invalid", "minutes are needed");
    assert.equal((await pay("FERRO-AIR-0400", {minutes: 31})).request?.errorCode, "duration-invalid");
    assert.equal((await pay("FERRO-LON-0001", {minutes: 5})).request?.errorCode, "failed-precondition", "a car park is a stay");
    assert.equal((await pay("FERRO-AIR-9999", {minutes: 5})).request?.errorCode, "not-found");
    assert.equal((await pay("FERRO-AIR-0400", {minutes: 5, visitRef: "x"})).request?.errorCode, "invalid-argument");
    assert.equal((await pay("FERRO-AIR-0400", {minutes: 5, authorityPence: 1})).request?.errorCode, "failed-precondition",
      "a request carrying its own price is refused");
  });

  it("treats each visit as its own charge, and a retry as the same one", async () => {
    await seed();
    const first = await pay("FERRO-AIR-0004");
    const second = await pay("FERRO-AIR-0004", {visitRef: "another-visit-1"});
    assert.notEqual(first.payment?.visitId, second.payment?.visitId);
    assert.notEqual(first.request?.paymentIntentId, second.request?.paymentIntentId);
    const retry = await pay("FERRO-AIR-0004");
    assert.equal(retry.request?.paymentIntentId, first.request?.paymentIntentId);
  });
});
