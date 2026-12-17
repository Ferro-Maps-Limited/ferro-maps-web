import assert from "node:assert/strict";
import {describe, it} from "node:test";
import {newsletterRowId, syncNewsletterPreference, type NewRow, type OptInStore} from "../src/newsletter/appOptIn";
import {runNewsletterRequest} from "../src/newsletter/sendRequest";
import {newsletterRecipient} from "../src/newsletter/recipients";

const TOKEN = "t".repeat(43);
const CONSENT = "Send me Ferro Maps news and offers by email. I can unsubscribe at any time.";

function memoryStore(email: string | null, rows: Record<string, NewRow | {source: string}> = {}) {
  const prefs: Record<string, {rowId: string | null; state: string}> = {};
  const store: OptInStore = {
    async userEmail() {
      return email;
    },
    async rowExists(id) {
      return id in rows;
    },
    async createRow(id, row) {
      rows[id] = row;
    },
    async deleteRow(id) {
      delete rows[id];
    },
    async updatePreference(uid, fields) {
      prefs[uid] = fields;
    },
  };
  return {store, rows, prefs};
}

describe("newsletter opt-in from the apps", () => {
  it("uses the website's row id for the same address", () => {
    assert.equal(newsletterRowId("Ada.L@Example.com"), "newsletter_ada_l_example_com");
  });

  it("adds a consented newsletter row the send will pick up", async () => {
    const {store, rows, prefs} = memoryStore("ada@example.com");
    const result = await syncNewsletterPreference("ada", {subscribed: true, consentText: CONSENT, platform: "ios"}, store, () => TOKEN);
    assert.equal(result, "subscribed");
    const row = rows.newsletter_ada_example_com as NewRow;
    assert.equal(row.consentGiven, true);
    assert.equal(row.source, "newsletter");
    assert.equal(row.uid, "ada");
    assert.equal(row.consentText, CONSENT);
    assert.equal(row.platform, "ios");
    assert.deepEqual(prefs.ada, {rowId: "newsletter_ada_example_com", state: "subscribed"});
    const recipient = newsletterRecipient({id: "newsletter_ada_example_com", ...row});
    assert.equal(recipient?.email, "ada@example.com");
  });

  it("does nothing more once synced, so its own write does not loop", async () => {
    const {store, rows} = memoryStore("ada@example.com");
    await syncNewsletterPreference("ada", {subscribed: true, consentText: CONSENT}, store, () => TOKEN);
    const again = await syncNewsletterPreference("ada", {subscribed: true, rowId: "newsletter_ada_example_com", state: "subscribed"}, store);
    assert.equal(again, "unchanged");
    assert.equal(Object.keys(rows).length, 1);
  });

  it("reuses a website signup for the same email and keeps its token", async () => {
    const website = {source: "newsletter", email: "ada@example.com", consentGiven: true, unsubscribeToken: "w".repeat(43)};
    const {store, rows} = memoryStore("ada@example.com", {newsletter_ada_example_com: website as never});
    const result = await syncNewsletterPreference("ada", {subscribed: true, consentText: CONSENT}, store);
    assert.equal(result, "joined-existing");
    assert.equal(rows.newsletter_ada_example_com, website);
  });

  it("records no-email when the profile has no address", async () => {
    const {store, rows, prefs} = memoryStore(null);
    assert.equal(await syncNewsletterPreference("ada", {subscribed: true, consentText: CONSENT}, store), "no-email");
    assert.equal(Object.keys(rows).length, 0);
    assert.equal(prefs.ada.state, "no-email");
  });

  it("removes the row when the switch goes off", async () => {
    const {store, rows, prefs} = memoryStore("ada@example.com");
    await syncNewsletterPreference("ada", {subscribed: true, consentText: CONSENT}, store, () => TOKEN);
    const off = await syncNewsletterPreference("ada", {subscribed: false, rowId: "newsletter_ada_example_com", state: "subscribed"}, store);
    assert.equal(off, "unsubscribed");
    assert.equal(Object.keys(rows).length, 0);
    assert.deepEqual(prefs.ada, {rowId: null, state: "unsubscribed"});
    assert.equal(await syncNewsletterPreference("ada", {subscribed: false, state: "unsubscribed"}, store), "unchanged");
  });

  it("moves the row when the driver's email changed", async () => {
    const {store, rows} = memoryStore("ada@new.com", {newsletter_ada_old_com: {source: "newsletter"}});
    await syncNewsletterPreference("ada", {subscribed: true, consentText: CONSENT, rowId: "newsletter_ada_old_com", state: "subscribed"}, store, () => TOKEN);
    assert.deepEqual(Object.keys(rows), ["newsletter_ada_new_com"]);
  });
});

describe("newsletter sends from the admin dashboard", () => {
  const ok = {ok: true as const, mode: "dry-run" as const, issueId: "issue-1", subject: "S", recipients: 3, skippedNewsletter: 0,
    preview: {text: "", html: "<p>", listUnsubscribe: "", listUnsubscribePost: "", unsubscribePage: ""}};

  it("refuses a requester who is not an admin", async () => {
    let ran = false;
    const out = await runNewsletterRequest({requestedBy: "ada", issueId: "issue-1", mode: "send"}, {
      isAdmin: async () => false,
      execute: async () => {
        ran = true; return ok;
      },
    });
    assert.deepEqual(out, {status: "failed", error: "This account is not an admin."});
    assert.equal(ran, false);
  });

  it("runs the request and stores the outcome without the ok flag", async () => {
    const seen: unknown[] = [];
    const out = await runNewsletterRequest({requestedBy: "staff", issueId: "issue-1", mode: "test", to: " a@b.co "}, {
      isAdmin: async () => true,
      execute: async (request, uid) => {
        seen.push(request, uid); return ok;
      },
    });
    assert.deepEqual(seen, [{mode: "test", issueId: "issue-1", to: "a@b.co"}, "staff"]);
    assert.equal(out.status, "done");
    assert.equal((out as {result: Record<string, unknown>}).result.recipients, 3);
    assert.equal("ok" in (out as {result: Record<string, unknown>}).result, false);
  });

  it("passes on a refused send as failed", async () => {
    const out = await runNewsletterRequest({requestedBy: "staff", issueId: "issue-9", mode: "dry-run"}, {
      isAdmin: async () => true,
      execute: async () => ({ok: false, status: 404, error: "No newsletter issue with that id."}),
    });
    assert.deepEqual(out, {status: "failed", error: "No newsletter issue with that id."});
  });
});
