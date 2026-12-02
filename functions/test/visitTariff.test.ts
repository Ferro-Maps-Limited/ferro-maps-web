import assert from "node:assert/strict";
import {describe, it} from "node:test";
import type {FmppTariffBand} from "../src/parking/privateSheet/fmpp.js";
import {
  parseVisitTariff,
  visitPrice,
  visitTariffFrom,
  type VisitTariff,
} from "../src/parking/privateSheet/visitTariff.js";

/* The "Tariffs - UK Airports" rows as published on 2 Dec 2026 (duration, pounds, confidence, notes). */
function band(duration: string, pounds: number, confidence = "Verified", notes = ""): FmppTariffBand {
  return {duration, pricePence: Math.round(pounds * 100), confidence, notes};
}

const HEATHROW_DROP_OFF = [band("Per entry / each visit", 7, "Verified",
  "Official Terminal Drop-Off Charge, not a duration tariff. Incurred on entry (ANPR).")];
const HEATHROW_T4_PRIORITY = [
  band("Up to 10 minutes", 7),
  band("11–29 minutes", 14),
  band("30–60 minutes", 25),
  band("2 hours (calculated to daily cap)", 50, "Calculated"),
  band("8 hours (calculated to daily cap)", 200, "Calculated"),
  band("Maximum daily charge", 200),
];
const GATWICK = [
  band("Up to 10 minutes", 10, "Verified", "Minimum charge; no free minutes. Blue Badge exempt only if pre-registered."),
  band("Each additional minute (official: “£1 for each additional minute up to 20 minutes”)", 1),
  band("30 minutes (maximum stay) — capped at maximum daily charge", 30, "Calculated"),
  band("Maximum daily charge", 30),
];
const LONDON_CITY = [
  band("0–5 minutes (per visit)", 8),
  band("Each additional minute after 5 minutes", 1),
  band("0–5 minutes (London black taxis only, TfL-registered)", 7),
];
const LUTON = [band("Up to 12 minutes", 9), band("Each additional minute after 12 minutes (max stay 30 minutes)", 1)];
const STANSTED = [
  band("Up to 15 minutes", 10),
  band("Over 15 minutes (max stay 30 minutes)", 28),
  band("Re-entry within 30 minutes of first entering", 28),
];
const MANCHESTER = [band("Up to 5 minutes", 5.5), band("Up to 10 minutes", 6.5), band("Up to 30 minutes (maximum stay)", 25)];
const MANCHESTER_EXPRESS = [
  band("Up to 15 minutes (maximum stay)", 6.6),
  band("Overstay beyond 15 minutes (overstay charge)", 60),
];
const EAST_MIDLANDS = [band("Up to 10 minutes", 8), band("Each minute after the first 10 minutes (maximum stay 30 minutes)", 1)];
const SOUTHEND = [band("Per visit (up to 10 minutes)", 8)];

describe("airport visit tariffs", () => {
  it("reads every published UK Airports zone", () => {
    const cases: [string, FmppTariffBand[], number | undefined, VisitTariff][] = [
      ["Heathrow drop-off", HEATHROW_DROP_OFF, undefined, {e: 700}],
      ["Heathrow T4 Priority Pick-Up", HEATHROW_T4_PRIORITY, undefined, {b: [10, 700, 29, 1400, 60, 2500], m: 60, c: 20000}],
      ["Gatwick", GATWICK, 30, {b: [10, 1000], i: [1, 100], m: 30, c: 3000}],
      ["London City", LONDON_CITY, 10, {b: [5, 800], i: [1, 100], m: 10}],
      ["Luton", LUTON, 30, {b: [12, 900], i: [1, 100], m: 30}],
      ["Stansted", STANSTED, 30, {b: [15, 1000, 30, 2800], m: 30}],
      ["Manchester", MANCHESTER, 30, {b: [5, 550, 10, 650, 30, 2500], m: 30}],
      ["Manchester Express", MANCHESTER_EXPRESS, 15, {b: [15, 660], m: 15}],
      ["East Midlands", EAST_MIDLANDS, 30, {b: [10, 800], i: [1, 100], m: 30}],
      ["Southend", SOUTHEND, 10, {e: 800}],
    ];
    for (const [name, bands, max, want] of cases) {
      assert.deepEqual(parseVisitTariff(bands, max), want, name);
    }
  });

  it("prices a visit by its minutes, with the per-minute extra and the cap", () => {
    const gatwick = parseVisitTariff(GATWICK, 30) as VisitTariff;
    assert.equal(visitPrice(gatwick, 1), 1000);
    assert.equal(visitPrice(gatwick, 10), 1000);
    assert.equal(visitPrice(gatwick, 11), 1100);
    assert.equal(visitPrice(gatwick, 30), 3000);
    assert.equal(visitPrice(gatwick, 31), null, "longer than the maximum stay");
    assert.equal(visitPrice(gatwick, 0), null);
    assert.equal(visitPrice(gatwick), null, "a banded zone needs the minutes");
    const t4 = parseVisitTariff(HEATHROW_T4_PRIORITY) as VisitTariff;
    assert.equal(visitPrice(t4, 29), 1400);
    assert.equal(visitPrice(t4, 30), 2500);
    assert.equal(visitPrice(t4, 61), null, "calculated hours are not on sale");
    const stansted = parseVisitTariff(STANSTED, 30) as VisitTariff;
    assert.equal(visitPrice(stansted, 16), 2800);
    assert.equal(visitPrice({e: 700}), 700, "an entry charge needs no minutes");
    assert.equal(visitPrice({b: [10, 1000], i: [5, 300], m: 30, c: 1500}, 12), 1300);
    assert.equal(visitPrice({b: [10, 1000], i: [5, 300], m: 30, c: 1500}, 30), 1500);
  });

  it("leaves a zone off sale when a row is unclear or the rows disagree", () => {
    assert.equal(parseVisitTariff([band("Up to 10 minutes", 10), band("Pay what you like", 3)], 30), null);
    assert.equal(parseVisitTariff([band("Up to 10 minutes", 10), band("Each additional minute", 1)]), null,
      "a per-minute extra needs a maximum stay");
    assert.equal(parseVisitTariff([band("Up to 10 minutes", 10), band("Up to 5 minutes", 12)], 30), null, "not rising");
    assert.equal(parseVisitTariff([band("Per entry / each visit", 7), band("Up to 10 minutes", 9)]), null);
    assert.equal(parseVisitTariff([band("Up to 15 minutes (maximum stay)", 6)], 30), null, "two maximum stays");
    assert.equal(parseVisitTariff([band("Up to 10 minutes", 10, "Calculated")], 10), null, "nothing checked");
    assert.equal(parseVisitTariff([]), null);
  });

  it("only prices from a well-formed stored tariff", () => {
    assert.deepEqual(visitTariffFrom({e: 700}), {e: 700});
    const gatwick = {b: [10, 1000], i: [1, 100], m: 30, c: 3000};
    assert.deepEqual(visitTariffFrom(gatwick), gatwick);
    assert.equal(visitTariffFrom({b: [10, 1000], m: 30}), null, "no way to price minutes 11 to 30");
    assert.equal(visitTariffFrom({b: [10, 1000, 5, 1200], m: 10}), null);
    assert.equal(visitTariffFrom({e: 0}), null);
    assert.equal(visitTariffFrom({e: 700, b: [10, 700], m: 10}), null);
    assert.equal(visitTariffFrom("700"), null);
    assert.equal(visitTariffFrom(null), null);
  });
});
