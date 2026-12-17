/**
 * Newsletter opt-in from the apps, and newsletter sends from the admin dashboard.
 */
const fs = require("fs");
const path = require("path");
const test = require("node:test");
const {initializeTestEnvironment, assertFails, assertSucceeds} = require("@firebase/rules-unit-testing");
const {doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp, addDoc, collection} = require("firebase/firestore");

const RULES = fs.readFileSync(path.join(__dirname, "../../firestore.rules"), "utf8");
const CONSENT = "Send me Ferro Maps news and offers by email. I can unsubscribe at any time.";
let env;

test.before(async () => {
  env = await initializeTestEnvironment({projectId: "demo-ferromaps-newsletter", firestore: {rules: RULES}});
});
test.after(async () => { await env.cleanup(); });
test.beforeEach(async () => { await env.clearFirestore(); });

test("a driver can opt in and out of the newsletter for themselves only", async () => {
  const ada = env.authenticatedContext("ada").firestore();
  const bob = env.authenticatedContext("bob").firestore();
  const ref = doc(ada, "newsletterPreferences", "ada");
  await assertFails(setDoc(ref, {subscribed: true, updatedAt: serverTimestamp()}));
  await assertFails(setDoc(ref, {subscribed: true, consentText: CONSENT, updatedAt: serverTimestamp(), rowId: "newsletter_x"}));
  await assertFails(setDoc(ref, {subscribed: true, consentText: CONSENT, platform: "web", updatedAt: serverTimestamp()}));
  await assertSucceeds(setDoc(ref, {subscribed: true, consentText: CONSENT, platform: "ios", updatedAt: serverTimestamp()}));
  await assertFails(setDoc(doc(bob, "newsletterPreferences", "ada"), {subscribed: false, updatedAt: serverTimestamp()}));
  await assertFails(getDoc(doc(bob, "newsletterPreferences", "ada")));
  await assertSucceeds(getDoc(ref));
  await assertSucceeds(updateDoc(ref, {subscribed: false, updatedAt: serverTimestamp()}));
  await assertFails(updateDoc(ref, {state: "subscribed"}));
  await assertFails(deleteDoc(ref));
  const admin = env.authenticatedContext("staff", {role: "admin"}).firestore();
  await assertSucceeds(getDoc(doc(admin, "newsletterPreferences", "ada")));
});

test("the server-written fields can stay while the driver flips the switch", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "newsletterPreferences", "ada"), {
      subscribed: true, consentText: CONSENT, platform: "android", rowId: "newsletter_ada_example_com", state: "subscribed",
    });
  });
  const ada = env.authenticatedContext("ada").firestore();
  await assertSucceeds(updateDoc(doc(ada, "newsletterPreferences", "ada"), {subscribed: false, updatedAt: serverTimestamp()}));
  await assertFails(updateDoc(doc(ada, "newsletterPreferences", "ada"), {subscribed: true, consentText: "", updatedAt: serverTimestamp()}));
});

test("only an admin can ask for a newsletter send, and only in the agreed shape", async () => {
  const admin = env.authenticatedContext("staff", {role: "admin"}).firestore();
  const support = env.authenticatedContext("helper", {role: "support"}).firestore();
  const driver = env.authenticatedContext("ada").firestore();
  const base = {requestedBy: "staff", issueId: "issue-1", status: "pending", createdAt: serverTimestamp()};
  await assertSucceeds(addDoc(collection(admin, "newsletterSendRequests"), {...base, mode: "dry-run"}));
  await assertSucceeds(addDoc(collection(admin, "newsletterSendRequests"), {...base, mode: "test", to: "a@b.co"}));
  await assertSucceeds(addDoc(collection(admin, "newsletterSendRequests"), {...base, mode: "send"}));
  await assertFails(addDoc(collection(admin, "newsletterSendRequests"), {...base, mode: "send", to: "a@b.co"}));
  await assertFails(addDoc(collection(admin, "newsletterSendRequests"), {...base, mode: "test"}));
  await assertFails(addDoc(collection(admin, "newsletterSendRequests"), {...base, mode: "blast"}));
  await assertFails(addDoc(collection(admin, "newsletterSendRequests"), {...base, mode: "send", status: "done"}));
  await assertFails(addDoc(collection(admin, "newsletterSendRequests"), {...base, mode: "send", requestedBy: "someone"}));
  await assertFails(addDoc(collection(support, "newsletterSendRequests"), {...base, requestedBy: "helper", mode: "dry-run"}));
  await assertFails(addDoc(collection(driver, "newsletterSendRequests"), {...base, requestedBy: "ada", mode: "dry-run"}));
  const ref = await addDoc(collection(admin, "newsletterSendRequests"), {...base, mode: "dry-run"});
  await assertSucceeds(getDoc(ref));
  await assertFails(updateDoc(ref, {status: "done"}));
  await assertFails(getDoc(doc(driver, "newsletterSendRequests", ref.id)));
});
