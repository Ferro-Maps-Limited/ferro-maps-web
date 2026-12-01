/**
 * Payments desk rules: bank balance, Stripe balance refresh, driver email,
 * order assignment and the assignee list. Admin only; nothing here lets a
 * client move money or mark its own request done.
 */
const fs = require("fs");
const path = require("path");
const {describe, it, before, beforeEach, after} = require("node:test");
const {initializeTestEnvironment, assertFails, assertSucceeds} = require("@firebase/rules-unit-testing");
const {doc, getDoc, setDoc, updateDoc, serverTimestamp} = require("firebase/firestore");

const RULES = fs.readFileSync(path.join(__dirname, "../../firestore.rules"), "utf8");

describe("payments desk rules", () => {
  let env;

  before(async () => {
    env = await initializeTestEnvironment({
      projectId: "demo-ferromaps-desk-rules",
      firestore: {rules: RULES},
    });
  });

  beforeEach(async () => {
    await env.clearFirestore();
  });

  after(async () => {
    await env.cleanup();
  });

  const adminDb = () => env.authenticatedContext("admin-uid", {role: "admin", email: "desk@ferromaps.com"}).firestore();
  const supportDb = () => env.authenticatedContext("help-uid", {role: "support", email: "help@ferromaps.com"}).firestore();
  const driverDb = () => env.authenticatedContext("alice", {email: "alice@example.com"}).firestore();

  it("lets an admin set the bank balance with their own email, and nobody else", async () => {
    const body = (over = {}) => ({
      requestedBy: "admin-uid",
      requestedByEmail: "desk@ferromaps.com",
      balancePence: 123_400,
      note: "Monday bank check",
      status: "pending",
      createdAt: serverTimestamp(),
      ...over,
    });
    await assertSucceeds(setDoc(doc(adminDb(), "fundingBalanceRequests", "b-1"), body()));
    await assertSucceeds(setDoc(doc(adminDb(), "fundingBalanceRequests", "b-0"), body({balancePence: 0})));
    await assertFails(setDoc(doc(adminDb(), "fundingBalanceRequests", "b-2"), body({requestedByEmail: "someone@else.com"})));
    await assertFails(setDoc(doc(adminDb(), "fundingBalanceRequests", "b-3"), body({balancePence: -1})));
    await assertFails(setDoc(doc(adminDb(), "fundingBalanceRequests", "b-4"), body({balancePence: 10_000_001})));
    await assertFails(setDoc(doc(adminDb(), "fundingBalanceRequests", "b-5"), body({balancePence: 12.5})));
    await assertFails(setDoc(doc(adminDb(), "fundingBalanceRequests", "b-6"), body({status: "done"})));
    await assertFails(setDoc(doc(adminDb(), "fundingBalanceRequests", "b-7"), body({changePence: 5})));
    await assertFails(setDoc(doc(supportDb(), "fundingBalanceRequests", "b-8"), body({requestedBy: "help-uid", requestedByEmail: "help@ferromaps.com"})));
    await assertFails(setDoc(doc(driverDb(), "fundingBalanceRequests", "b-9"), body({requestedBy: "alice", requestedByEmail: "alice@example.com"})));
    await assertFails(updateDoc(doc(adminDb(), "fundingBalanceRequests", "b-1"), {status: "done"}));
    await assertSucceeds(getDoc(doc(adminDb(), "fundingBalanceRequests", "b-1")));
    await assertFails(getDoc(doc(driverDb(), "fundingBalanceRequests", "b-1")));
  });

  it("keeps who topped up on a top-up, only as the admin's own email", async () => {
    const body = (over = {}) => ({
      requestedBy: "admin-uid",
      requestedByEmail: "desk@ferromaps.com",
      amountPence: 5000,
      status: "pending",
      createdAt: serverTimestamp(),
      ...over,
    });
    await assertSucceeds(setDoc(doc(adminDb(), "fundingTopUpRequests", "t-1"), body()));
    const {requestedByEmail: _omit, ...withoutEmail} = body();
    await assertSucceeds(setDoc(doc(adminDb(), "fundingTopUpRequests", "t-2"), withoutEmail));
    await assertFails(setDoc(doc(adminDb(), "fundingTopUpRequests", "t-3"), body({requestedByEmail: "other@ferromaps.com"})));
  });

  it("lets an admin ask for the Stripe balance but not write it", async () => {
    await assertSucceeds(setDoc(doc(adminDb(), "stripeBalanceRequests", "s-1"), {
      requestedBy: "admin-uid", status: "pending", createdAt: serverTimestamp(),
    }));
    await assertFails(setDoc(doc(adminDb(), "stripeBalanceRequests", "s-2"), {
      requestedBy: "admin-uid", status: "pending", createdAt: serverTimestamp(), availablePence: 1,
    }));
    await assertFails(setDoc(doc(driverDb(), "stripeBalanceRequests", "s-3"), {
      requestedBy: "alice", status: "pending", createdAt: serverTimestamp(),
    }));
    await assertFails(setDoc(doc(adminDb(), "funding", "stripe"), {availablePence: 1}));
    await assertSucceeds(getDoc(doc(adminDb(), "funding", "stripe")));
    await assertFails(getDoc(doc(driverDb(), "funding", "stripe")));
  });

  it("lets an admin press Email driver for a payment id only", async () => {
    const body = (over = {}) => ({
      requestedBy: "admin-uid", paymentIntentId: "pi_test1", status: "pending", createdAt: serverTimestamp(), ...over,
    });
    await assertSucceeds(setDoc(doc(adminDb(), "driverEmailRequests", "e-1"), body()));
    await assertFails(setDoc(doc(adminDb(), "driverEmailRequests", "e-2"), body({paymentIntentId: "not-a-payment"})));
    await assertFails(setDoc(doc(adminDb(), "driverEmailRequests", "e-3"), body({to: "someone@example.com"})));
    await assertFails(setDoc(doc(supportDb(), "driverEmailRequests", "e-4"), body({requestedBy: "help-uid"})));
    await assertFails(setDoc(doc(driverDb(), "driverEmailRequests", "e-5"), body({requestedBy: "alice"})));
    await assertFails(updateDoc(doc(adminDb(), "driverEmailRequests", "e-1"), {status: "done"}));
  });

  it("lets an admin assign an order to a name or clear it", async () => {
    const body = (assignee) => ({assignee, assignedBy: "admin-uid", assignedAt: serverTimestamp()});
    await assertSucceeds(setDoc(doc(adminDb(), "paymentDeskAssignments", "pi_test1"), body("VA")));
    await assertSucceeds(setDoc(doc(adminDb(), "paymentDeskAssignments", "pi_test1"), body(null)));
    await assertFails(setDoc(doc(adminDb(), "paymentDeskAssignments", "pi_test1"), body("")));
    await assertFails(setDoc(doc(adminDb(), "paymentDeskAssignments", "pi_test1"), body("x".repeat(41))));
    await assertFails(setDoc(doc(adminDb(), "paymentDeskAssignments", "not-a-payment"), body("VA")));
    await assertFails(setDoc(doc(adminDb(), "paymentDeskAssignments", "pi_test2"), {...body("VA"), assignedBy: "someone"}));
    await assertFails(setDoc(doc(adminDb(), "paymentDeskAssignments", "pi_test2"), {...body("VA"), status: "fulfilled"}));
    await assertFails(setDoc(doc(supportDb(), "paymentDeskAssignments", "pi_test2"), {...body("VA"), assignedBy: "help-uid"}));
    await assertFails(setDoc(doc(driverDb(), "paymentDeskAssignments", "pi_test2"), {...body("VA"), assignedBy: "alice"}));
    await assertFails(getDoc(doc(driverDb(), "paymentDeskAssignments", "pi_test1")));
  });

  it("lets an admin keep the assignee list, up to 20 names", async () => {
    const body = (names) => ({names, updatedBy: "admin-uid", updatedAt: serverTimestamp()});
    await assertSucceeds(setDoc(doc(adminDb(), "paymentDesk", "assignees"), body(["Bot", "VA"])));
    await assertFails(setDoc(doc(adminDb(), "paymentDesk", "assignees"), body(Array.from({length: 21}, (_, i) => `n${i}`))));
    await assertFails(setDoc(doc(adminDb(), "paymentDesk", "other"), body(["Bot"])));
    await assertFails(setDoc(doc(driverDb(), "paymentDesk", "assignees"), {...body(["Me"]), updatedBy: "alice"}));
    await assertFails(getDoc(doc(driverDb(), "paymentDesk", "assignees")));
  });
});
