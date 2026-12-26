import {randomBytes} from "crypto";
import {FieldValue, GeoPoint, Timestamp, type DocumentReference, type Firestore} from "firebase-admin/firestore";
import {geohash} from "../parking/privateSheet/geohash.js";
import {SUMMARIES_COLLECTION} from "./collections.js";
import {percentFromConfidence} from "./confidence.js";
import {assertNoPrices, PriceLeakError} from "./priceGuard.js";
import {londonCalendarDate, londonLocalToUtcMs} from "./time.js";
import {storedFieldsMatch, SUMMARY_VOLATILE_FIELDS} from "./writeDiff.js";

/*
 * config/flags.plannerSummaries is the client switch. config/plannerSummaries.enabled
 * is the server switch. Either one missing, false, or unreadable means off.
 * A map is on only when its enabled field is true. Nothing else turns this on.
 */
export function flagIsOn(value: unknown): boolean {
  if (value === true) return true;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return (value as {enabled?: unknown}).enabled === true;
}

export async function plannerSummariesEnabled(db: Firestore): Promise<boolean> {
  const [flags, server] = await Promise.all([
    db.doc("config/flags").get(),
    db.doc("config/plannerSummaries").get(),
  ]);
  return flagIsOn(flags.get("plannerSummaries")) && server.get("enabled") === true;
}

/* The first instant of the next London calendar day. That is the end of the event's UK day. */
export function endOfLondonDayMs(startMs: number): number | null {
  const day = londonCalendarDate(startMs);
  if (!day) return null;
  const [year, month, date] = day.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, date));
  next.setUTCDate(next.getUTCDate() + 1);
  return londonLocalToUtcMs(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), 0, 0);
}

/*
 * Server-only map from the public summary id back to the pin.
 * Clients cannot read or write it. The public id is not the hotspot id.
 */
export const SUMMARY_KEYS_COLLECTION = "plannerSummaryKeys";

export const SUMMARY_FIELDS = [
  "windowStart",
  "windowEnd",
  "confidence",
  "geohash4",
  "expireAt",
  "updatedAt",
  "name",
  "venue",
  "address",
  "description",
] as const;

/* The words the Plan row shows. The pin already shows the same words on the map. */
const NAME_FIELDS = ["name", "venue", "address", "description"] as const;
const MAX_TEXT = 160;

export interface SummaryWriter {
  set(ref: DocumentReference, data: Record<string, unknown>): unknown;
  delete(ref: DocumentReference): unknown;
}

export interface ExistingSummaryKey {
  id: string;
  windowStart: Timestamp | null;
  windowEnd: Timestamp | null;
}

export interface SummaryKeyDoc {
  hotspotId: string;
  windowStart: Timestamp;
  windowEnd: Timestamp;
  expireAt: Timestamp;
}

export interface SummaryUpsert {
  id: string;
  data: Record<string, unknown>;
  key: SummaryKeyDoc;
}

export interface SummaryPlan {
  deletes: string[];
  upsert: SummaryUpsert | null;
  /* Several UK windows for one place. When set, `upsert` is not also written. */
  upserts?: SummaryUpsert[];
}

export interface PlannerWindow {
  startAt: string;
  endAt: string;
}

/* 32 hex characters. Not derived from the hotspot id. */
export function opaqueSummaryId(): string {
  return randomBytes(16).toString("hex");
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

function asGeoPoint(value: unknown): GeoPoint | null {
  if (value instanceof GeoPoint) return value;
  if (!value || typeof value !== "object") return null;
  const point = value as {latitude?: unknown; longitude?: unknown};
  if (typeof point.latitude !== "number" || typeof point.longitude !== "number") return null;
  if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) return null;
  return new GeoPoint(point.latitude, point.longitude);
}

function asTimestamp(value: unknown): Timestamp | null {
  return value instanceof Timestamp ? value : null;
}

function eventStart(pin: Record<string, unknown>): Timestamp | null {
  const events = asRecord(pin.events);
  return asTimestamp(events?.start_time);
}

function sameStamp(left: Timestamp | null, right: Timestamp | null): boolean {
  if (!left || !right) return false;
  return left.toMillis() === right.toMillis();
}

/* Whole-number percent. A band word is not stored. */
export function wholePercent(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  if (value < 0 || value > 100) return null;
  return value;
}

/* The first non-blank text, on one line and cut to MAX_TEXT. */
function firstText(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value !== "string") continue;
    const text = value.replace(/\s+/g, " ").trim();
    if (text) return text.slice(0, MAX_TEXT);
  }
  return null;
}

/* Text the price guard accepts. A name like "Bolt Arena" is left out, not the whole summary. */
function priceSafe(text: string | null): string | null {
  if (!text) return null;
  try {
    assertNoPrices(text);
    return text;
  } catch {
    return null;
  }
}

/*
 * The event name, venue, address and description, read the way the app names a map pin
 * (PlannerPinIdentity.read). Summaries carried none of these while the Plan was a paid
 * feature; with every feature open (4 Dec 2026), two events in one cell with the same
 * window left both Plan rows blank.
 */
export function plannerSummaryNames(pin: Record<string, unknown>): Partial<Record<typeof NAME_FIELDS[number], string>> {
  const events = asRecord(pin.events);
  const picked = {
    name: firstText(pin.name, pin.title, pin.eventTitle, pin.event_title, events?.name, events?.title,
      events?.event_title),
    venue: firstText(pin.venue, pin.venueName, pin.locationName, pin.location_name, events?.venue_name,
      events?.location_name),
    address: firstText(pin.address, pin.place, events?.address, events?.arrival_address, events?.departure_address),
    description: firstText(pin.description),
  };
  const out: Partial<Record<typeof NAME_FIELDS[number], string>> = {};
  for (const key of NAME_FIELDS) {
    const text = priceSafe(picked[key]);
    if (text) out[key] = text;
  }
  return out;
}

/*
 * The public document. The event's name, venue, address and description when the pin has
 * them; no coordinates, hotspot id, event start, or strength band. confidence is the whole-number percent
 * when the forecast has one (a fraction such as 0.72 is stored as 72). expireAt is the end of the UK day of the event
 * start, or of windowStart when the pin has no event start, and never earlier
 * than windowEnd.
 * geohash4 is precision 4 so a phone can query its cell and the eight neighbours.
 * That query is a single field, so Firestore's automatic index covers it.
 */
export function buildPlannerSummary(pin: Record<string, unknown>): Record<string, unknown> | null {
  const forecast = asRecord(pin.forecast);
  if (!forecast || forecast.state !== "available") return null;
  const windowStart = asTimestamp(forecast.startAt);
  const windowEnd = asTimestamp(forecast.endAt);
  const location = asGeoPoint(pin.location);
  if (!windowStart || !windowEnd || !location) return null;
  if (windowEnd.toMillis() <= windowStart.toMillis()) return null;
  const expireFrom = eventStart(pin) ?? windowStart;
  const baseMs = endOfLondonDayMs(expireFrom.toMillis());
  if (baseMs == null) return null;
  const expireMs = Math.max(baseMs, windowEnd.toMillis());
  const data: Record<string, unknown> = {
    windowStart,
    windowEnd,
    geohash4: geohash(location.latitude, location.longitude, 4),
    expireAt: Timestamp.fromMillis(expireMs),
    updatedAt: FieldValue.serverTimestamp(),
  };
  const confidence = percentFromConfidence(forecast.confidencePercent);
  if (confidence != null) data.confidence = confidence;
  Object.assign(data, plannerSummaryNames(pin));
  for (const key of Object.keys(data)) {
    if (!SUMMARY_FIELDS.includes(key as typeof SUMMARY_FIELDS[number])) throw new Error("summary-field");
  }
  assertSummaryPrices(data);
  return data;
}

/* Numeric confidence is the percent on this document. The price guard otherwise rejects that key. */
function assertSummaryPrices(data: Record<string, unknown>): void {
  const confidence = data.confidence;
  if (confidence != null && wholePercent(confidence) == null) throw new PriceLeakError();
  const rest: Record<string, unknown> = {...data};
  delete rest.confidence;
  assertNoPrices(rest);
}

function shouldDelete(pin: Record<string, unknown>): boolean {
  if (!Object.prototype.hasOwnProperty.call(pin, "forecast")) return false;
  const forecast = pin.forecast;
  if (forecast == null) return true;
  const record = asRecord(forecast);
  if (!record || record.state === "no_prediction") return true;
  if (record.state !== "available") return false;
  return buildPlannerSummary(pin) == null;
}

/*
 * One opaque id per forecast window. The same window keeps its id.
 * A different window, a clear, no_prediction, a stale row, or a pin that has
 * lost its location deletes the old summary and its key. A missing event
 * start uses windowStart for the day end and keeps the summary. expireAt
 * is that day end, or windowEnd when the window runs later.
 */
export function planPlannerSummary(
  hotspotId: string,
  pin: Record<string, unknown>,
  existing: ExistingSummaryKey[],
  newId: () => string = opaqueSummaryId,
): SummaryPlan {
  if (shouldDelete(pin)) return {deletes: existing.map((key) => key.id), upsert: null};
  const data = buildPlannerSummary(pin);
  if (!data) return {deletes: [], upsert: null};
  const windowStart = data.windowStart as Timestamp;
  const windowEnd = data.windowEnd as Timestamp;
  const match = existing.find((key) => {
    return sameStamp(key.windowStart, windowStart) && sameStamp(key.windowEnd, windowEnd);
  });
  const id = match?.id ?? newId();
  return {
    deletes: existing.filter((key) => key.id !== id).map((key) => key.id),
    upsert: {
      id,
      data,
      key: {
        hotspotId,
        windowStart,
        windowEnd,
        expireAt: data.expireAt as Timestamp,
      },
    },
  };
}

/*
 * One summary per UK window. A window that is written again keeps its id.
 * A summary for a window that is no longer in the list is deleted. A pin
 * with no location keeps whatever summaries it already has.
 */
export function planPlannerWindows(
  hotspotId: string,
  pin: Record<string, unknown>,
  windows: PlannerWindow[],
  existing: ExistingSummaryKey[],
  newId: () => string = opaqueSummaryId,
): SummaryPlan {
  const forecast = asRecord(pin.forecast);
  if (!forecast || forecast.state !== "available") {
    return planPlannerSummary(hotspotId, pin, existing, newId);
  }
  const upserts: SummaryUpsert[] = [];
  const used = new Set<string>();
  for (const window of windows) {
    const startMs = Date.parse(window.startAt);
    const endMs = Date.parse(window.endAt);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;
    const start = Timestamp.fromMillis(startMs);
    const end = Timestamp.fromMillis(endMs);
    const data = buildPlannerSummary({
      ...pin,
      forecast: {...forecast, state: "available", startAt: start, endAt: end},
    });
    if (!data) continue;
    const match = existing.find((key) => {
      return !used.has(key.id) && sameStamp(key.windowStart, start) && sameStamp(key.windowEnd, end);
    });
    const id = match?.id ?? newId();
    used.add(id);
    upserts.push({
      id,
      data,
      key: {
        hotspotId,
        windowStart: start,
        windowEnd: end,
        expireAt: data.expireAt as Timestamp,
      },
    });
  }
  if (upserts.length === 0) return {deletes: [], upsert: null, upserts: []};
  return {
    deletes: existing.filter((key) => !used.has(key.id)).map((key) => key.id),
    upsert: null,
    upserts,
  };
}

export function summaryKeyFromDoc(id: string, data: Record<string, unknown> | undefined): ExistingSummaryKey {
  return {
    id,
    windowStart: asTimestamp(data?.windowStart),
    windowEnd: asTimestamp(data?.windowEnd),
  };
}

export async function loadSummaryKeys(db: Firestore, hotspotId: string): Promise<ExistingSummaryKey[]> {
  const snap = await db.collection(SUMMARY_KEYS_COLLECTION).where("hotspotId", "==", hotspotId).get();
  return snap.docs.map((doc) => summaryKeyFromDoc(doc.id, doc.data()));
}

/* One scan for a writer that touches many pins, instead of one query per pin. */
export async function loadAllSummaryKeys(db: Firestore): Promise<Map<string, ExistingSummaryKey[]>> {
  const snap = await db.collection(SUMMARY_KEYS_COLLECTION).get();
  const byHotspot = new Map<string, ExistingSummaryKey[]>();
  for (const doc of snap.docs) {
    const data = doc.data() as Record<string, unknown>;
    const hotspotId = typeof data.hotspotId === "string" ? data.hotspotId : "";
    if (!hotspotId) continue;
    const list = byHotspot.get(hotspotId) ?? [];
    list.push(summaryKeyFromDoc(doc.id, data));
    byHotspot.set(hotspotId, list);
  }
  return byHotspot;
}

function keyFields(key: SummaryKeyDoc): Record<string, unknown> {
  return {
    hotspotId: key.hotspotId,
    windowStart: key.windowStart,
    windowEnd: key.windowEnd,
    expireAt: key.expireAt,
  };
}

/*
 * Drop upserts whose public summary and server key already match. updatedAt
 * is a server stamp and is ignored, so a 15-minute rewrite does not fan out.
 */
export async function dropUnchangedSummaryWrites(db: Firestore, plan: SummaryPlan): Promise<SummaryPlan> {
  const upserts = plan.upserts ?? (plan.upsert ? [plan.upsert] : []);
  if (upserts.length === 0) return plan;
  const kept: SummaryUpsert[] = [];
  for (const upsert of upserts) {
    const [summary, key] = await Promise.all([
      db.collection(SUMMARIES_COLLECTION).doc(upsert.id).get(),
      db.collection(SUMMARY_KEYS_COLLECTION).doc(upsert.id).get(),
    ]);
    const summarySame = summary.exists &&
      storedFieldsMatch(summary.data() as Record<string, unknown>, upsert.data, SUMMARY_VOLATILE_FIELDS);
    const keySame = key.exists &&
      storedFieldsMatch(key.data() as Record<string, unknown>, keyFields(upsert.key));
    if (summarySame && keySame) continue;
    kept.push(upsert);
  }
  if (plan.upserts) return {deletes: plan.deletes, upsert: null, upserts: kept};
  return {deletes: plan.deletes, upsert: kept[0] ?? null};
}

/* Replace the summary so a later write cannot leave a removed field behind. */
export function applySummaryPlan(
  batch: SummaryWriter,
  db: Firestore,
  plan: SummaryPlan,
): number {
  let ops = 0;
  for (const id of plan.deletes) {
    batch.delete(db.collection(SUMMARIES_COLLECTION).doc(id));
    batch.delete(db.collection(SUMMARY_KEYS_COLLECTION).doc(id));
    ops += 2;
  }
  const upserts = plan.upserts ?? (plan.upsert ? [plan.upsert] : []);
  for (const upsert of upserts) {
    const keyData: Record<string, unknown> = {...upsert.key};
    assertSummaryPrices(upsert.data);
    assertNoPrices(keyData);
    batch.set(db.collection(SUMMARIES_COLLECTION).doc(upsert.id), upsert.data);
    batch.set(db.collection(SUMMARY_KEYS_COLLECTION).doc(upsert.id), keyData);
    ops += 2;
  }
  return ops;
}

export {SUMMARIES_COLLECTION};
