import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {describe, it} from "node:test";
import {GeoPoint, Timestamp, type Firestore} from "firebase-admin/firestore";
import {geohash} from "../src/parking/privateSheet/geohash";
import {londonCalendarDate} from "../src/surge/time";
import {
  buildPlannerSummary,
  endOfLondonDayMs,
  flagIsOn,
  opaqueSummaryId,
  planPlannerSummary,
  planPlannerWindows,
  plannerSummariesEnabled,
  plannerSummaryNames,
  type ExistingSummaryKey,
} from "../src/surge/plannerSummaries";

const FORBIDDEN = [
  "place",
  "location",
  "lat",
  "lng",
  "latitude",
  "longitude",
  "geohash",
  "geohash5",
  "hotspotId",
  "strength",
  "hasForecast",
  "confidencePercent",
  "startAt",
];

function pin(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: "Home Side v -",
    city: "London",
    area: "Greenwich",
    location: new GeoPoint(51.503, -0.003),
    events: {
      venue_name: "The O2",
      start_time: Timestamp.fromDate(new Date("2026-07-15T14:00:00.000Z")),
      end_time: Timestamp.fromDate(new Date("2026-07-15T16:00:00.000Z")),
    },
    removeBy: Timestamp.fromDate(new Date("2026-07-15T19:00:00.000Z")),
    forecast: {
      state: "available",
      startAt: Timestamp.fromDate(new Date("2026-07-15T16:00:00.000Z")),
      endAt: Timestamp.fromDate(new Date("2026-07-15T18:30:00.000Z")),
      strength: "high",
      confidence: "medium",
      confidencePercent: 75,
    },
    ...extra,
  };
}

describe("planner summary document", () => {
  it("ends the UK day at the next London midnight, in winter and in summer", () => {
    const winter = Date.parse("2026-01-15T15:00:00.000Z");
    const summer = Date.parse("2026-07-15T14:00:00.000Z");
    assert.equal(endOfLondonDayMs(winter), Date.parse("2026-01-16T00:00:00.000Z"));
    assert.equal(endOfLondonDayMs(summer), Date.parse("2026-07-15T23:00:00.000Z"));
    assert.equal(endOfLondonDayMs(Date.parse("2026-07-15T23:30:00.000Z")), Date.parse("2026-07-16T23:00:00.000Z"));
  });

  it("stores the window, the percent, a precision-4 geohash, and the event's name and venue", () => {
    const data = buildPlannerSummary(pin());
    if (!data) throw new Error("expected a summary");
    assert.equal((data.windowStart as Timestamp).toMillis(), Date.parse("2026-07-15T16:00:00.000Z"));
    assert.equal((data.windowEnd as Timestamp).toMillis(), Date.parse("2026-07-15T18:30:00.000Z"));
    assert.equal(data.confidence, 75);
    assert.equal(data.geohash4, geohash(51.503, -0.003, 4));
    assert.equal(String(data.geohash4).length, 4);
    assert.equal((data.expireAt as Timestamp).toMillis(), Date.parse("2026-07-15T23:00:00.000Z"));
    for (const key of FORBIDDEN) assert.equal(Object.prototype.hasOwnProperty.call(data, key), false, key);
    // Nafiu, 4 Dec 2026: two London concerts with the same window left both Plan rows blank.
    assert.equal(data.name, "Home Side v -");
    assert.equal(data.venue, "The O2");
    const fraction = buildPlannerSummary(pin({forecast: {...pin().forecast as object, confidencePercent: 0.72}}));
    assert.equal(fraction?.confidence, 72);
    const unusable = buildPlannerSummary(pin({forecast: {...pin().forecast as object, confidencePercent: 72.4}}));
    assert.equal(Object.prototype.hasOwnProperty.call(unusable ?? {}, "confidence"), false);
    assert.equal(JSON.stringify(data).includes("high"), false);
    assert.equal(JSON.stringify(data).includes("medium"), false);
  });

  it("names the row the way the app names a map pin, and leaves out text the price guard refuses", () => {
    const sheet = plannerSummaryNames({name: "  Placebo   (30th Anniversary) ",
      description: "Concert at OVO Arena Wembley, London"});
    assert.deepEqual(sheet, {name: "Placebo (30th Anniversary)", description: "Concert at OVO Arena Wembley, London"});
    const feed = plannerSummaryNames({events: {title: "Arrivals", venue_name: "Heathrow T5",
      arrival_address: "Heathrow Airport, Hounslow TW6"}});
    assert.deepEqual(feed, {name: "Arrivals", venue: "Heathrow T5", address: "Heathrow Airport, Hounslow TW6"});
    assert.deepEqual(plannerSummaryNames({name: "", title: "Fallback title"}), {name: "Fallback title"});
    // The whole summary is still written: only the refused words are left out.
    const guarded = buildPlannerSummary(pin({name: "Bolt Arena night", description: "Tickets £20"}));
    assert.equal(guarded?.name, undefined);
    assert.equal(guarded?.description, undefined);
    assert.equal(guarded?.venue, "The O2");
    assert.equal(String(plannerSummaryNames({name: "x".repeat(400)}).name).length, 160);
    assert.deepEqual(plannerSummaryNames({}), {});
  });

  it("uses a new opaque id per window and keeps the id when the same window is written again", () => {
    const hotspotId = "sheet_o2";
    const ids = ["aaaa", "bbbb"];
    const first = planPlannerSummary(hotspotId, pin(), [], () => ids.shift() ?? "cccc");
    if (!first.upsert) throw new Error("expected a summary");
    assert.equal(first.upsert.id, "aaaa");
    assert.notEqual(first.upsert.id, hotspotId);
    assert.equal(first.upsert.key.hotspotId, hotspotId);
    const kept: ExistingSummaryKey = {
      id: first.upsert.id,
      windowStart: first.upsert.key.windowStart,
      windowEnd: first.upsert.key.windowEnd,
    };
    const again = planPlannerSummary(hotspotId, pin(), [kept], () => "bbbb");
    assert.equal(again.upsert?.id, "aaaa");
    assert.deepEqual(again.deletes, []);
    const moved = pin({
      forecast: {
        state: "available",
        startAt: Timestamp.fromDate(new Date("2026-07-16T16:00:00.000Z")),
        endAt: Timestamp.fromDate(new Date("2026-07-16T18:30:00.000Z")),
        strength: "low",
        confidencePercent: 40,
      },
    });
    const next = planPlannerSummary(hotspotId, moved, [kept], () => "bbbb");
    assert.equal(next.upsert?.id, "bbbb");
    assert.deepEqual(next.deletes, ["aaaa"]);
    const fresh = opaqueSummaryId();
    assert.notEqual(fresh, hotspotId);
    assert.equal(fresh.includes(hotspotId), false);
  });

  it("keeps each UK window for one place and deletes a window that is no longer planned", () => {
    const windows = [
      {startAt: "2026-07-15T16:00:00.000Z", endAt: "2026-07-15T17:00:00.000Z"},
      {startAt: "2026-07-15T21:00:00.000Z", endAt: "2026-07-15T22:00:00.000Z"},
    ];
    const ids = ["aaaa", "bbbb", "cccc"];
    const first = planPlannerWindows("swan", pin(), windows, [], () => ids.shift() ?? "dddd");
    assert.equal(first.upsert, null);
    assert.deepEqual(first.upserts?.map((item) => item.id), ["aaaa", "bbbb"]);
    assert.deepEqual(first.deletes, []);
    const existing: ExistingSummaryKey[] = (first.upserts ?? []).map((item) => ({
      id: item.id,
      windowStart: item.key.windowStart,
      windowEnd: item.key.windowEnd,
    }));
    existing.push({
      id: "stale",
      windowStart: Timestamp.fromDate(new Date("2026-07-15T12:00:00.000Z")),
      windowEnd: Timestamp.fromDate(new Date("2026-07-15T15:00:00.000Z")),
    });
    const again = planPlannerWindows("swan", pin(), windows, existing, () => "cccc");
    assert.deepEqual(again.upserts?.map((item) => item.id), ["aaaa", "bbbb"]);
    assert.deepEqual(again.deletes, ["stale"]);
    assert.equal(again.upserts?.[0].data.confidence, 75);
  });

  it("computes expireAt from the event start, and from windowStart when that start is missing", () => {
    const early = pin({
      events: {start_time: Timestamp.fromDate(new Date("2026-07-14T22:00:00.000Z"))},
      forecast: {
        state: "available",
        startAt: Timestamp.fromDate(new Date("2026-07-14T20:00:00.000Z")),
        endAt: Timestamp.fromDate(new Date("2026-07-14T22:30:00.000Z")),
        strength: "high",
        confidence: "medium",
        confidencePercent: 75,
      },
    });
    const fromEvent = buildPlannerSummary(early);
    if (!fromEvent) throw new Error("expected a summary");
    assert.equal((fromEvent.expireAt as Timestamp).toMillis(), Date.parse("2026-07-14T23:00:00.000Z"));
    assert.equal(Object.prototype.hasOwnProperty.call(fromEvent, "startAt"), false);

    const fromWindow = buildPlannerSummary(pin({events: {}}));
    if (!fromWindow) throw new Error("expected a summary");
    assert.equal((fromWindow.expireAt as Timestamp).toMillis(), Date.parse("2026-07-15T23:00:00.000Z"));
    assert.equal(Object.prototype.hasOwnProperty.call(fromWindow, "startAt"), false);
  });

  it("keeps expireAt at or after windowEnd when a pin with no event start runs past the UK day end", () => {
    const windowEnd = Timestamp.fromDate(new Date("2026-07-16T02:00:00.000Z"));
    const data = buildPlannerSummary(pin({
      events: {},
      forecast: {
        state: "available",
        startAt: Timestamp.fromDate(new Date("2026-07-15T21:00:00.000Z")),
        endAt: windowEnd,
        strength: "high",
        confidencePercent: 60,
      },
    }));
    if (!data) throw new Error("expected a summary");
    const expireAt = data.expireAt as Timestamp;
    assert.ok(expireAt.toMillis() >= windowEnd.toMillis());
    assert.equal(expireAt.toMillis(), windowEnd.toMillis());
    assert.ok(expireAt.toMillis() > Date.parse("2026-07-15T23:00:00.000Z"));
    assert.equal(Object.prototype.hasOwnProperty.call(data, "startAt"), false);
  });

  it("sets expireAt to windowEnd when the window crosses UK midnight", () => {
    const windowEnd = Timestamp.fromDate(new Date("2026-07-15T23:30:00.000Z"));
    const data = buildPlannerSummary(pin({
      events: {start_time: Timestamp.fromDate(new Date("2026-07-15T18:00:00.000Z"))},
      forecast: {
        state: "available",
        startAt: Timestamp.fromDate(new Date("2026-07-15T21:30:00.000Z")),
        endAt: windowEnd,
        strength: "medium",
        confidencePercent: 50,
      },
    }));
    if (!data) throw new Error("expected a summary");
    const expireAt = data.expireAt as Timestamp;
    assert.equal(expireAt.toMillis(), windowEnd.toMillis());
    assert.equal(londonCalendarDate((data.windowStart as Timestamp).toMillis()), "2026-07-15");
    assert.equal(londonCalendarDate(expireAt.toMillis()), "2026-07-16");
    assert.equal(expireAt.toMillis() > Date.parse("2026-07-15T23:00:00.000Z"), true);
  });

  it("deletes the summary and its key when the forecast is cleared, empty, or has lost its location", () => {
    const existing: ExistingSummaryKey[] = [{
      id: "kept",
      windowStart: Timestamp.fromDate(new Date("2026-07-15T16:00:00.000Z")),
      windowEnd: Timestamp.fromDate(new Date("2026-07-15T18:30:00.000Z")),
    }];
    assert.deepEqual(planPlannerSummary("pin", pin({forecast: null}), existing).deletes, ["kept"]);
    assert.equal(planPlannerSummary("pin", pin({forecast: null}), existing).upsert, null);
    assert.deepEqual(planPlannerSummary("pin", pin({forecast: {state: "no_prediction"}}), existing).deletes, ["kept"]);
    const withoutStart = planPlannerSummary("pin", pin({events: {}}), existing);
    assert.deepEqual(withoutStart.deletes, []);
    assert.equal(withoutStart.upsert?.id, "kept");
    assert.equal(
      (withoutStart.upsert?.data.expireAt as Timestamp).toMillis(),
      Date.parse("2026-07-15T23:00:00.000Z"),
    );
    assert.equal(Object.prototype.hasOwnProperty.call(withoutStart.upsert?.data, "startAt"), false);
    assert.deepEqual(planPlannerSummary("pin", pin({location: null}), existing).deletes, ["kept"]);
    const rest = pin();
    delete rest.forecast;
    assert.deepEqual(planPlannerSummary("pin", rest, existing).deletes, []);
    assert.equal(planPlannerSummary("pin", rest, existing).upsert, null);
  });

  it("treats a missing flag as off", () => {
    assert.equal(flagIsOn(undefined), false);
    assert.equal(flagIsOn(false), false);
    assert.equal(flagIsOn("true"), false);
    assert.equal(flagIsOn({}), false);
    assert.equal(flagIsOn({enabled: false}), false);
    assert.equal(flagIsOn(true), true);
    assert.equal(flagIsOn({enabled: true}), true);
  });

  it("gates all three forecast writers on the server switch", () => {
    for (const name of ["syncStadiumSurgeSheet.ts", "attachCategoryForecasts.ts", "recordForecastHistory.ts"]) {
      const source = readFileSync(join(__dirname, "../src/surge", name), "utf8");
      assert.equal(source.includes("plannerSummariesEnabled"), true, name);
      assert.equal(source.includes("summariesEnabled: await plannerSummariesEnabled"), true, name);
    }
  });
});

describe("plannerSummariesEnabled", () => {
  it("is on only when both switches are on", async () => {
    const docs = new Map<string, Record<string, unknown> | undefined>([
      ["config/flags", undefined],
      ["config/plannerSummaries", undefined],
    ]);
    const db = {
      doc(path: string) {
        return {
          async get() {
            const data = docs.get(path);
            return {get: (key: string) => data?.[key]};
          },
        };
      },
    } as unknown as Firestore;
    assert.equal(await plannerSummariesEnabled(db), false);
    docs.set("config/flags", {plannerSummaries: true});
    assert.equal(await plannerSummariesEnabled(db), false);
    docs.set("config/plannerSummaries", {enabled: true});
    assert.equal(await plannerSummariesEnabled(db), true);
    docs.set("config/flags", {});
    assert.equal(await plannerSummariesEnabled(db), false);
  });
});
