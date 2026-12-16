import assert from "node:assert/strict";
import {describe, it} from "node:test";
import type {Request, Response} from "express";
import {handleUnsubscribe} from "../src/newsletter/unsubscribeHttp";
import {
  isNewsletterSignup,
  isUnsubscribeToken,
  newsletterFunctionUrl,
  newsletterMailHeaders,
  newsletterPageLink,
  readUnsubscribeRequest,
  unsubscribeNewsletterToken,
  type UnsubscribeRow,
  type UnsubscribeStore,
} from "../src/newsletter/unsubscribe";

const TOKEN = "a".repeat(43);
const OTHER = "b".repeat(43);

function memory(rows: UnsubscribeRow[]): UnsubscribeStore & {deleted: string[]} {
  const deleted: string[] = [];
  return {
    deleted,
    async findByToken(token) {
      return rows.filter((row) => (row as UnsubscribeRow & {token?: string}).token === token)
        .map(({id, source}) => ({id, source}));
    },
    async delete(id) {
      deleted.push(id);
      const index = rows.findIndex((row) => row.id === id);
      if (index >= 0) rows.splice(index, 1);
    },
  };
}

function row(id: string, source: unknown, token: string): UnsubscribeRow & {token: string} {
  return {id, source, token};
}

describe("newsletter unsubscribe", () => {
  it("accepts only a 43-character token", () => {
    assert.equal(isUnsubscribeToken(TOKEN), true);
    assert.equal(isUnsubscribeToken(TOKEN.slice(0, 42)), false);
    assert.equal(isUnsubscribeToken(`${TOKEN}x`), false);
    assert.equal(isUnsubscribeToken(`${TOKEN.slice(0, 42)}.`), false);
    assert.equal(newsletterPageLink(TOKEN).includes("ada@"), false);
  });

  it("deletes a newsletter row and leaves an older waitlist row", async () => {
    const store = memory([
      row("newsletter_ada_example_com", "newsletter", TOKEN),
      row("ada_example_com", undefined, TOKEN),
      row("newsletter_other_example_com", "waitlist", TOKEN),
    ]);
    assert.equal(await unsubscribeNewsletterToken(store, TOKEN), "removed");
    assert.deepEqual(store.deleted, ["newsletter_ada_example_com"]);
    assert.equal(isNewsletterSignup("ada_example_com", undefined), false);
    assert.equal(isNewsletterSignup("newsletter_other_example_com", "waitlist"), false);
  });

  it("does nothing for a guessed token", async () => {
    const store = memory([row("newsletter_ada_example_com", "newsletter", TOKEN)]);
    assert.equal(await unsubscribeNewsletterToken(store, OTHER), "absent");
    assert.deepEqual(store.deleted, []);
  });

  it("a second removal is a calm absence, and a new signup can use the id again", async () => {
    const rows = [row("newsletter_ada_example_com", "newsletter", TOKEN)];
    const store = memory(rows);
    assert.equal(await unsubscribeNewsletterToken(store, TOKEN), "removed");
    assert.equal(await unsubscribeNewsletterToken(store, TOKEN), "absent");
    rows.push(row("newsletter_ada_example_com", "newsletter", OTHER));
    assert.equal(await unsubscribeNewsletterToken(store, OTHER), "removed");
  });

  it("GET and a bare POST do not remove anyone", () => {
    assert.equal(readUnsubscribeRequest("GET", {t: TOKEN}, {}).action, "get");
    assert.equal(readUnsubscribeRequest("POST", {t: TOKEN}, {}).action, "reject");
    assert.deepEqual(readUnsubscribeRequest("POST", {t: TOKEN}, {confirm: "1"}), {
      action: "remove",
      token: TOKEN,
      respond: "redirect",
    });
    assert.equal(readUnsubscribeRequest("POST", {t: TOKEN}, {"List-Unsubscribe": "One-Click"}).action, "remove");
    assert.equal(readUnsubscribeRequest("POST", {t: "nope"}, {confirm: "1"}).action, "reject");
  });

  it("describes the headers a future email would add", () => {
    const headers = newsletterMailHeaders("https://example.test/unsubscribeNewsletter", TOKEN);
    assert.equal(headers.listUnsubscribePost, "List-Unsubscribe=One-Click");
    assert.match(headers.listUnsubscribe, new RegExp(`^<https://example\\.test/unsubscribeNewsletter\\?t=${TOKEN}>$`));
    assert.equal(headers.pageLink, `https://www.ferromaps.com/unsubscribe?t=${TOKEN}`);
    assert.equal(newsletterFunctionUrl("ferro-maps-demo"), "https://europe-west2-ferro-maps-demo.cloudfunctions.net/unsubscribeNewsletter");
    assert.equal(newsletterFunctionUrl("Bad_Project"), null);
  });
});

function fakeRes(): Response & {statusCode: number; location: string; sent: string} {
  const res = {
    statusCode: 0,
    location: "",
    sent: "",
    setHeader() {
      return res;
    },
    redirect(code: number, url: string) {
      res.statusCode = code;
      res.location = url;
    },
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    send(body: string) {
      res.sent = body;
    },
  };
  return res as unknown as Response & {statusCode: number; location: string; sent: string};
}

describe("unsubscribe HTTP", () => {
  it("a GET redirects to the confirmation page and deletes nothing", async () => {
    const store = memory([row("newsletter_ada_example_com", "newsletter", TOKEN)]);
    const res = fakeRes();
    await handleUnsubscribe({method: "GET", query: {t: TOKEN}, body: {}} as unknown as Request, res, store);
    assert.equal(res.statusCode, 302);
    assert.equal(res.location, `https://www.ferromaps.com/unsubscribe?t=${TOKEN}`);
    assert.deepEqual(store.deleted, []);
  });

  it("a confirmed POST deletes the newsletter row and shows the done page", async () => {
    const store = memory([row("newsletter_ada_example_com", "newsletter", TOKEN)]);
    const res = fakeRes();
    await handleUnsubscribe(
      {method: "POST", query: {}, body: {t: TOKEN, confirm: "1"}} as unknown as Request,
      res,
      store
    );
    assert.equal(res.statusCode, 303);
    assert.equal(res.location, "https://www.ferromaps.com/unsubscribe?done=1");
    assert.deepEqual(store.deleted, ["newsletter_ada_example_com"]);
  });

  it("one-click POST removes the row and answers 200", async () => {
    const store = memory([row("newsletter_ada_example_com", "newsletter", TOKEN)]);
    const res = fakeRes();
    await handleUnsubscribe(
      {method: "POST", query: {t: TOKEN}, body: {"List-Unsubscribe": "One-Click"}} as unknown as Request,
      res,
      store
    );
    assert.equal(res.statusCode, 200);
    assert.deepEqual(store.deleted, ["newsletter_ada_example_com"]);
  });

  it("a second POST and a guessed token both land on the calm done page", async () => {
    const store = memory([]);
    const again = fakeRes();
    await handleUnsubscribe(
      {method: "POST", query: {t: TOKEN}, body: {confirm: "1"}} as unknown as Request,
      again,
      store
    );
    assert.equal(again.location, "https://www.ferromaps.com/unsubscribe?done=1");
    const guessed = fakeRes();
    await handleUnsubscribe(
      {method: "POST", query: {t: "not-a-token"}, body: {confirm: "1"}} as unknown as Request,
      guessed,
      store
    );
    assert.equal(guessed.location, "https://www.ferromaps.com/unsubscribe?done=invalid");
    assert.deepEqual(store.deleted, []);
  });
});
