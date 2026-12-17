import assert from "node:assert/strict";
import {describe, it} from "node:test";
import type {Request, Response} from "express";
import {
  APPLE_STORE_URL,
  APP_STORE_BADGE_URL,
  GOOGLE_PLAY_BADGE_URL,
  PLAY_STORE_URL,
  getNewsletterIssue,
} from "../src/newsletter/issues";
import {newsletterRecipient, selectRecipients, type WaitlistRow} from "../src/newsletter/recipients";
import {firebaseTokenFromHeaders, handleSendNewsletter, readSendRequest} from "../src/newsletter/sendHttp";
import {
  CLAIM_LEASE_MS,
  decideClaim,
  executeNewsletterSend,
  type NewsletterStore,
  type OutboundMail,
} from "../src/newsletter/sendIssue";
import {
  CONSENT_LINE,
  FOOTER_BRAND,
  NEWSLETTER_LOGO_URL,
  NEWSLETTER_PREVIEW_TOKEN,
  renderNewsletter,
  type NewsletterIssue,
} from "../src/newsletter/template";
import {isUnsubscribeToken, newsletterMailHeaders} from "../src/newsletter/unsubscribe";

const TOKEN = "a".repeat(43);
const OTHER = "b".repeat(43);
const PROJECT = "ferro-maps-staging-v2";
const ACTOR = "admin-1";
const PARKING = "In Ferro Maps, tap P to see the three nearest checked car parks. " +
  "Each one shows who can park, when, and the price right now. " +
  "Pay for your stay straight from the app, and Ferro pays the car park for you. " +
  "You pay the parking price plus a £1.60 Ferro fee, and your receipt comes by email.";
const NOTE = "Signs at the car park always take priority, so check them before you park.";
const OPENING = "Between jobs, parking shouldn't mean hunting for change or a different app for every car park.";

function row(partial: Partial<WaitlistRow> & {id: string}): WaitlistRow {
  return {
    email: "ada@example.com",
    source: "newsletter",
    consentGiven: true,
    unsubscribeToken: TOKEN,
    ...partial,
  };
}

function eligible(id: string, email: string, token: string = TOKEN): WaitlistRow {
  return row({id, email, unsubscribeToken: token});
}

type Delivery = {status: "sending" | "sent"; claimedAtMs: number; email: string; sentBy: string};

function memoryStore(rows: WaitlistRow[]) {
  const deliveries = new Map<string, Delivery>();
  const key = (issueId: string, recipientId: string) => `${issueId}/${recipientId}`;
  const store: NewsletterStore = {
    async listWaitlist() {
      return rows;
    },
    async claimDelivery(issueId, recipientId, email, sentBy, now) {
      const current = deliveries.get(key(issueId, recipientId));
      const existing = current ? {status: current.status, claimedAtMs: current.claimedAtMs} : null;
      const decision = decideClaim(existing, now, CLAIM_LEASE_MS);
      if (decision === "claimed") {
        deliveries.set(key(issueId, recipientId), {status: "sending", claimedAtMs: now, email, sentBy});
      }
      return decision;
    },
    async markSent(issueId, recipientId) {
      const current = deliveries.get(key(issueId, recipientId));
      if (current && current.status === "sending") current.status = "sent";
    },
    async releaseClaim(issueId, recipientId) {
      const current = deliveries.get(key(issueId, recipientId));
      if (current && current.status === "sending") deliveries.delete(key(issueId, recipientId));
    },
  };
  return {store, deliveries, key};
}

function shown(html: string): string {
  return html
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, "\"")
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");
}

describe("newsletter recipients", () => {
  it("keeps consented newsletter rows and drops everyone else", () => {
    const rows = [
      eligible("newsletter_ada_example_com", "ada@example.com", TOKEN),
      row({id: "newsletter_no_consent", email: "no@example.com", consentGiven: false, unsubscribeToken: OTHER}),
      row({id: "newsletter_word", email: "word@example.com", consentGiven: "true", unsubscribeToken: OTHER}),
      row({id: "newsletter_missing_token", email: "missing@example.com", unsubscribeToken: ""}),
      row({id: "newsletter_old_shape", email: "shape@example.com", source: "waitlist"}),
      row({id: "ada_example_com", email: "ada@example.com", source: undefined, consentGiven: true}),
      row({id: "bea_example_com", email: "bea@example.com", source: "newsletter", consentGiven: true}),
      row({id: "newsletter_blank", email: "  ", consentGiven: true, unsubscribeToken: OTHER}),
    ];
    const selected = selectRecipients(rows);
    assert.deepEqual(selected.recipients.map((recipient) => recipient.email), ["ada@example.com"]);
    assert.equal(selected.recipients[0].unsubscribeToken, TOKEN);
    assert.equal(selected.skippedNewsletter, 4);
    assert.equal(newsletterRecipient(rows[5]), null);
    assert.equal(newsletterRecipient(rows[4]), null);
  });
});

describe("newsletter template", () => {
  const page = `https://www.ferromaps.com/unsubscribe?t=${TOKEN}`;

  it("renders issue 1 with the approved wording, note, buttons and footer", () => {
    const issue = getNewsletterIssue("issue-1");
    assert.ok(issue);
    const rendered = renderNewsletter(issue, page);
    assert.equal(rendered.subject, "Find a car park, see the price, pay in Ferro");
    assert.equal(isUnsubscribeToken(NEWSLETTER_PREVIEW_TOKEN), true);
    const text = rendered.text;
    assert.ok(text.startsWith("Hi,\n\n" + OPENING));
    assert.ok(text.includes(PARKING));
    assert.ok(text.includes(NOTE));
    assert.ok(text.includes(`Download for iPhone: ${APPLE_STORE_URL}`));
    assert.ok(text.includes(`Get it on Android: ${PLAY_STORE_URL}`));
    assert.ok(text.endsWith(`${FOOTER_BRAND}\n${CONSENT_LINE} Unsubscribe: ${page}`));
    const html = shown(rendered.html);
    assert.ok(html.includes("Find a car park, see the price, pay in Ferro"));
    assert.ok(html.includes("Hi,"));
    assert.ok(html.includes(OPENING));
    assert.ok(html.includes(PARKING));
    assert.ok(html.includes(NOTE));
    assert.match(rendered.html, /class="note"/);
    assert.ok(rendered.html.includes(`href="${APPLE_STORE_URL}"`));
    assert.ok(rendered.html.includes(`href="${PLAY_STORE_URL}"`));
    assert.ok(rendered.html.includes(`src="${APP_STORE_BADGE_URL}"`));
    assert.ok(rendered.html.includes(`src="${GOOGLE_PLAY_BADGE_URL}"`));
    assert.ok(rendered.html.includes("alt=\"Download on the App Store\""));
    assert.ok(rendered.html.includes("alt=\"Get it on Google Play\""));
    assert.ok(APP_STORE_BADGE_URL.endsWith(".png") && GOOGLE_PLAY_BADGE_URL.endsWith(".png"));
    assert.equal(rendered.html.includes(">Download for iPhone</"), false);
    assert.ok(rendered.html.includes(`href="${page}"`));
    assert.ok(rendered.html.includes(">Unsubscribe</a>"));
    assert.ok(rendered.html.includes(CONSENT_LINE.replace(/'/g, "&#39;")));
    assert.ok(rendered.html.includes(`src="${NEWSLETTER_LOGO_URL}"`));
    assert.equal(NEWSLETTER_LOGO_URL, "https://www.ferromaps.com/site/img/logo-bird-96.png");
    assert.equal(rendered.html.includes("cid:"), false);
    assert.equal(rendered.html.includes("data:"), false);
    assert.match(rendered.html, /max-width:600px/);
    assert.match(rendered.html, /<table/);
    assert.match(rendered.html, /prefers-color-scheme:\s*dark/);
    assert.match(rendered.html, /mso-hide:all/);
  });

  it("builds the one-click headers and the personal page link", () => {
    const headers = newsletterMailHeaders(
      "https://europe-west2-ferro-maps-staging-v2.cloudfunctions.net/unsubscribeNewsletter",
      TOKEN
    );
    const expected = "<https://europe-west2-ferro-maps-staging-v2.cloudfunctions.net/" +
      `unsubscribeNewsletter?t=${TOKEN}>`;
    assert.equal(headers.listUnsubscribe, expected);
    assert.equal(headers.listUnsubscribePost, "List-Unsubscribe=One-Click");
    assert.equal(headers.pageLink, page);
  });

  it("can render a later issue without keeping issue 1's copy", () => {
    const later: NewsletterIssue = {
      id: "issue-2",
      subject: "A later note",
      preheader: "Just the preheader.",
      blocks: [
        {kind: "paragraph", text: "Hello again."},
        {kind: "buttons", buttons: [{label: "Open Ferro", href: "https://www.ferromaps.com/", tone: "accent"}]},
      ],
    };
    const rendered = renderNewsletter(later, page);
    assert.equal(rendered.subject, "A later note");
    assert.ok(shown(rendered.html).includes("Hello again."));
    assert.ok(rendered.html.includes("https://www.ferromaps.com/"));
    assert.ok(rendered.html.includes(">Open Ferro</"));
    assert.match(rendered.html, /v:roundrect/);
    assert.equal(rendered.html.includes("Find a car park"), false);
    assert.ok(rendered.html.includes(NEWSLETTER_LOGO_URL));
    assert.ok(rendered.text.includes(`${CONSENT_LINE} Unsubscribe: ${page}`));
    assert.equal(getNewsletterIssue("issue-2"), null);
  });

  it("escapes body text and refuses a non-https button", () => {
    const tricky: NewsletterIssue = {
      id: "issue-x",
      subject: "Safe <subject>",
      preheader: "Preview",
      blocks: [{kind: "paragraph", text: "A <script> tag & more"}],
    };
    const rendered = renderNewsletter(tricky, page);
    assert.ok(rendered.html.includes("A &lt;script&gt; tag &amp; more"));
    assert.equal(rendered.html.includes("<script>"), false);
    const bad: NewsletterIssue = {
      id: "issue-y",
      subject: "No",
      preheader: "No",
      blocks: [{kind: "buttons", buttons: [{label: "Bad", href: "javascript:alert(1)", tone: "ink"}]}],
    };
    assert.throws(() => renderNewsletter(bad, page), /https/);
  });
});

describe("newsletter send", () => {
  const rows = [
    eligible("newsletter_bea_example_com", "Bea@example.com", OTHER),
    eligible("newsletter_ada_example_com", "ada@example.com", TOKEN),
    row({id: "ada_example_com", email: "old@example.com", source: undefined, consentGiven: true}),
    row({id: "newsletter_nope", email: "nope@example.com", consentGiven: false, unsubscribeToken: OTHER}),
  ];

  async function run(
    mode: "dry-run" | "test" | "send",
    store: NewsletterStore,
    sendMail: (mail: OutboundMail) => Promise<void>,
    extra: {to?: string; now?: number} = {}
  ) {
    return executeNewsletterSend({
      issueId: "issue-1",
      mode,
      to: extra.to,
      actorUid: ACTOR,
      projectId: PROJECT,
      store,
      sendMail,
      now: extra.now ?? 1_700_000_000_000,
    });
  }

  it("dry-run counts recipients and previews with the example token, and sends nothing", async () => {
    const {store, deliveries} = memoryStore(rows);
    const mails: OutboundMail[] = [];
    const outcome = await run("dry-run", store, async (mail) => {
      mails.push(mail);
    });
    assert.equal(outcome.ok, true);
    if (!outcome.ok || outcome.mode !== "dry-run") return;
    assert.equal(outcome.recipients, 2);
    assert.equal(outcome.skippedNewsletter, 1);
    assert.equal(mails.length, 0);
    assert.equal(deliveries.size, 0);
    assert.equal(outcome.preview.unsubscribePage.includes(NEWSLETTER_PREVIEW_TOKEN), true);
    assert.equal(outcome.preview.unsubscribePage.includes(TOKEN), false);
    assert.equal(
      outcome.preview.listUnsubscribe,
      "<https://europe-west2-ferro-maps-staging-v2.cloudfunctions.net/" +
        `unsubscribeNewsletter?t=${NEWSLETTER_PREVIEW_TOKEN}>`
    );
    assert.equal(outcome.preview.listUnsubscribePost, "List-Unsubscribe=One-Click");
    assert.ok(outcome.preview.html.includes(NEWSLETTER_PREVIEW_TOKEN));
    assert.equal(outcome.preview.html.includes(TOKEN), false);
    assert.equal(outcome.preview.text.includes("old@example.com"), false);
  });

  it("sends only consented newsletter rows and skips them on a second run", async () => {
    const {store, deliveries} = memoryStore(rows);
    const mails: string[] = [];
    const first = await run("send", store, async (mail) => {
      mails.push(mail.to);
      assert.equal(mail.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
      assert.match(mail.headers["List-Unsubscribe"], new RegExp(`t=${mail.to === "ada@example.com" ? TOKEN : OTHER}`));
      assert.ok(mail.html.includes(mail.to === "ada@example.com" ? TOKEN : OTHER));
      assert.equal(mail.html.includes("old@example.com"), false);
    });
    assert.equal(first.ok, true);
    if (!first.ok || first.mode !== "send") return;
    assert.equal(first.sent, 2);
    assert.deepEqual(mails, ["ada@example.com", "Bea@example.com"]);
    assert.equal(deliveries.get("issue-1/newsletter_ada_example_com")?.status, "sent");
    assert.equal(deliveries.get("issue-1/newsletter_ada_example_com")?.sentBy, ACTOR);
    const second = await run("send", store, async () => {
      mails.push("again");
    });
    assert.equal(second.ok, true);
    if (!second.ok || second.mode !== "send") return;
    assert.equal(second.sent, 0);
    assert.equal(second.alreadySent, 2);
    assert.deepEqual(mails, ["ada@example.com", "Bea@example.com"]);
  });

  it("releases a failed claim so a retry can send, and leaves a fresh claim alone", async () => {
    const {store, deliveries, key} = memoryStore(rows);
    const now = 1_700_000_000_000;
    let failAda = true;
    const mails: string[] = [];
    const first = await run("send", store, async (mail) => {
      if (mail.to === "ada@example.com" && failAda) throw new Error("sendgrid down");
      mails.push(mail.to);
    }, {now});
    assert.equal(first.ok, true);
    if (!first.ok || first.mode !== "send") return;
    assert.equal(first.failed, 1);
    assert.deepEqual(first.failedRecipientIds, ["newsletter_ada_example_com"]);
    assert.equal(deliveries.has(key("issue-1", "newsletter_ada_example_com")), false);
    assert.equal(mails.length, 1);

    deliveries.set(key("issue-1", "newsletter_bea_example_com"), {
      status: "sending",
      claimedAtMs: now,
      email: "Bea@example.com",
      sentBy: ACTOR,
    });
    failAda = false;
    const during = await run("send", store, async (mail) => {
      mails.push(mail.to);
    }, {now: now + 1_000});
    assert.equal(during.ok, true);
    if (!during.ok || during.mode !== "send") return;
    assert.equal(during.sent, 1);
    assert.equal(during.inFlight, 1);
    assert.deepEqual(mails, ["Bea@example.com", "ada@example.com"]);

    const afterLease = await run("send", store, async (mail) => {
      mails.push(mail.to);
    }, {now: now + CLAIM_LEASE_MS + 5});
    assert.equal(afterLease.ok, true);
    if (!afterLease.ok || afterLease.mode !== "send") return;
    assert.equal(afterLease.sent, 1);
    assert.equal(afterLease.alreadySent, 1);
    assert.equal(mails.filter((address) => address === "Bea@example.com").length, 2);
  });

  it("test mode sends one address and does not mail the list", async () => {
    const {store, deliveries} = memoryStore(rows);
    const mails: OutboundMail[] = [];
    const outcome = await run("test", store, async (mail) => {
      mails.push(mail);
    }, {to: "editor@ferromaps.com"});
    assert.equal(outcome.ok, true);
    if (!outcome.ok || outcome.mode !== "test") return;
    assert.equal(outcome.sent, 1);
    assert.equal(outcome.unsubscribeLinked, false);
    assert.equal(mails.length, 1);
    assert.equal(mails[0].to, "editor@ferromaps.com");
    assert.ok(mails[0].html.includes(NEWSLETTER_PREVIEW_TOKEN));
    assert.equal(mails[0].headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
    assert.equal(deliveries.size, 0);
  });

  it("a test to a subscriber uses their token and blocks a second copy", async () => {
    const {store} = memoryStore(rows);
    const mails: string[] = [];
    const test = await run("test", store, async (mail) => {
      mails.push(mail.to);
      assert.ok(mail.html.includes(TOKEN));
      assert.equal(mail.html.includes(OTHER), false);
    }, {to: "ADA@example.com"});
    assert.equal(test.ok, true);
    if (!test.ok || test.mode !== "test") return;
    assert.equal(test.unsubscribeLinked, true);
    const again = await run("send", store, async (mail) => {
      mails.push(mail.to);
    });
    assert.equal(again.ok, true);
    if (!again.ok || again.mode !== "send") return;
    assert.equal(again.alreadySent, 1);
    assert.equal(again.sent, 1);
    assert.deepEqual(mails, ["ada@example.com", "Bea@example.com"]);
  });

  it("treats an unknown issue as missing and a bad project id as unusable", async () => {
    const {store} = memoryStore([]);
    const missing = await executeNewsletterSend({
      issueId: "issue-9",
      mode: "dry-run",
      actorUid: ACTOR,
      projectId: PROJECT,
      store,
      sendMail: async () => undefined,
    });
    assert.deepEqual(missing, {ok: false, status: 404, error: "No newsletter issue with that id."});
    const badProject = await executeNewsletterSend({
      issueId: "issue-1",
      mode: "dry-run",
      actorUid: ACTOR,
      projectId: "NOPE",
      store,
      sendMail: async () => undefined,
    });
    assert.equal(badProject.ok, false);
  });
});

describe("claim decision", () => {
  const now = 5_000_000;
  it("claims a free row, keeps a sent row, and waits out an open claim", () => {
    assert.equal(decideClaim(null, now, CLAIM_LEASE_MS), "claimed");
    assert.equal(decideClaim({status: "sent", claimedAtMs: now - 1}, now, CLAIM_LEASE_MS), "already-sent");
    assert.equal(decideClaim({status: "sending", claimedAtMs: now - 1_000}, now, CLAIM_LEASE_MS), "in-flight");
    assert.equal(
      decideClaim({status: "sending", claimedAtMs: now - CLAIM_LEASE_MS}, now, CLAIM_LEASE_MS),
      "claimed"
    );
  });
});

function fakeReq(method: string, headers: Record<string, string>, body: unknown): Request {
  const lower = Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));
  return {
    method,
    body,
    get(name: string) {
      return lower[name.toLowerCase()];
    },
  } as unknown as Request;
}

function fakeRes() {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    setHeader(name: string, value: string) {
      res.headers[name.toLowerCase()] = value;
      return res;
    },
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: unknown) {
      res.body = body;
    },
    send(body: string) {
      res.body = body;
    },
  };
  return res as typeof res & Response;
}

describe("send newsletter HTTP", () => {
  it("reads the firebase token from the dedicated header when both are present", () => {
    assert.equal(firebaseTokenFromHeaders({
      authorization: "Bearer google-token",
      firebaseAuthorization: "Bearer firebase-token",
    }), "firebase-token");
    assert.equal(firebaseTokenFromHeaders({authorization: "bearer abc.def"}), "abc.def");
    assert.equal(firebaseTokenFromHeaders({}), null);
  });

  it("rejects a send request that is not a dry-run, a test, or a real send", () => {
    assert.equal(readSendRequest({issueId: "issue-1", mode: "dry-run"}).ok, true);
    assert.equal(readSendRequest({issueId: "issue-1", mode: "send"}).ok, true);
    const test = readSendRequest({issueId: "issue-1", mode: "test", to: "ada@example.com"});
    assert.equal(test.ok, true);
    assert.equal(readSendRequest({issueId: "issue-1", mode: "test"}).ok, false);
    assert.equal(readSendRequest({issueId: "issue-1", mode: "send", to: "ada@example.com"}).ok, false);
    assert.equal(readSendRequest({issueId: "Issue 1", mode: "send"}).ok, false);
    assert.equal(readSendRequest(null).ok, false);
  });

  it("requires an admin token and does not run the send otherwise", async () => {
    let ran = false;
    const deps = {
      verifyIdToken: async (token: string) => {
        if (token === "bad") throw new Error("invalid");
        if (token === "support") return {uid: "support-1", role: "support" as const};
        if (token === "plain") return {uid: "driver-1", role: undefined};
        return {uid: "admin-1", role: "admin" as const};
      },
      execute: async () => {
        ran = true;
        return {ok: false as const, status: 404, error: "No newsletter issue with that id."};
      },
    };
    const missing = fakeRes();
    await handleSendNewsletter(fakeReq("POST", {}, {issueId: "issue-1", mode: "send"}), missing, deps);
    assert.equal(missing.statusCode, 401);
    const invalid = fakeRes();
    await handleSendNewsletter(
      fakeReq("POST", {Authorization: "Bearer bad"}, {issueId: "issue-1", mode: "send"}),
      invalid,
      deps
    );
    assert.equal(invalid.statusCode, 401);
    const support = fakeRes();
    await handleSendNewsletter(
      fakeReq("POST", {Authorization: "Bearer support"}, {issueId: "issue-1", mode: "send"}),
      support,
      deps
    );
    assert.equal(support.statusCode, 403);
    const plain = fakeRes();
    await handleSendNewsletter(
      fakeReq("POST", {Authorization: "Bearer plain"}, {issueId: "issue-1", mode: "send"}),
      plain,
      deps
    );
    assert.equal(plain.statusCode, 403);
    const get = fakeRes();
    await handleSendNewsletter(fakeReq("GET", {Authorization: "Bearer admin"}, {}), get, deps);
    assert.equal(get.statusCode, 405);
    assert.equal(ran, false);
    const unknown = fakeRes();
    await handleSendNewsletter(
      fakeReq("POST", {"X-Firebase-Authorization": "Bearer admin-token"}, {issueId: "missing", mode: "dry-run"}),
      unknown,
      deps
    );
    assert.equal(unknown.statusCode, 404);
    assert.equal(ran, true);
  });
});
