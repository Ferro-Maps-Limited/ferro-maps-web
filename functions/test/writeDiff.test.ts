import assert from "node:assert/strict";
import {describe, it} from "node:test";
import {GeoPoint, Timestamp} from "firebase-admin/firestore";
import {
  CATEGORY_VOLATILE_FIELDS,
  firestoreValuesEqual,
  STADIUM_VOLATILE_FIELDS,
  storedFieldsMatch,
} from "../src/surge/writeDiff";

describe("surge write diff", () => {
  it("treats timestamps and geopoints as equal when the stored values match", () => {
    const at = Timestamp.fromDate(new Date("2099-07-04T10:00:00.000Z"));
    const later = Timestamp.fromDate(new Date("2099-07-04T10:15:00.000Z"));
    assert.equal(firestoreValuesEqual(at, Timestamp.fromMillis(at.toMillis())), true);
    assert.equal(firestoreValuesEqual(at, later), false);
    assert.equal(
      firestoreValuesEqual(new GeoPoint(51.5, -0.1), new GeoPoint(51.5, -0.1)),
      true,
    );
    assert.equal(
      firestoreValuesEqual(new GeoPoint(51.5, -0.1), new GeoPoint(51.6, -0.1)),
      false,
    );
  });

  it("skips a stadium rewrite when only the fetch stamps moved", () => {
    const stored = {
      name: "Synthetic General Hospital",
      surgeEnded: false,
      location: new GeoPoint(51.501001, -0.101001),
      window_end: Timestamp.fromMillis(1_000),
      fetched_at: Timestamp.fromMillis(1_000),
      updatedFromSheetAt: Timestamp.fromMillis(1_000),
      jobs_accepted: 4,
    };
    const next = {
      name: "Synthetic General Hospital",
      surgeEnded: false,
      location: new GeoPoint(51.501001, -0.101001),
      window_end: Timestamp.fromMillis(1_000),
      fetched_at: Timestamp.fromMillis(2_000),
      updatedFromSheetAt: Timestamp.fromMillis(2_000),
    };
    assert.equal(storedFieldsMatch(stored, next, STADIUM_VOLATILE_FIELDS), true);
    assert.equal(storedFieldsMatch(stored, {...next, surgeEnded: true}, STADIUM_VOLATILE_FIELDS), false);
    assert.equal(storedFieldsMatch(undefined, next, STADIUM_VOLATILE_FIELDS), false);
  });

  it("skips a category rewrite when only forecastUpdatedAt moved", () => {
    const stored = {
      forecast: {state: "available", strength: "medium"},
      forecastSource: "sheet_venue_history",
      forecastUpdatedAt: Timestamp.fromMillis(1_000),
    };
    const next = {
      forecast: {state: "available", strength: "medium"},
      forecastSource: "sheet_venue_history",
      forecastUpdatedAt: Timestamp.fromMillis(2_000),
    };
    assert.equal(storedFieldsMatch(stored, next, CATEGORY_VOLATILE_FIELDS), true);
    assert.equal(
      storedFieldsMatch(stored, {...next, forecastSource: "tpc_watchlist_history"}, CATEGORY_VOLATILE_FIELDS),
      false,
    );
  });

  it("bounds a recorded-outcome scan to sheet pin ids", async () => {
    const {readFileSync} = await import("node:fs");
    const {join} = await import("node:path");
    const source = readFileSync(join(__dirname, "../src/surge/forecastHistoryCommit.ts"), "utf8");
    assert.match(source, /startAt\("sheet_"\)/);
    assert.match(source, /endAt\("sheet_\\uf8ff"\)/);
    assert.equal(source.includes("collection(HOTSPOTS_COLLECTION).get()"), false);
  });
});
