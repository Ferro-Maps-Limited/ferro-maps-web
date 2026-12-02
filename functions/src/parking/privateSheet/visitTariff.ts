import type {FmppTariffBand} from "./fmpp.js";
import {confidenceOk, isConcession} from "./tariffRates.js";

/*
 * Airport drop-off zones (the "UK Airports" FM-PP workbook, code AIR).
 *
 * The airport bills these by number plate after the visit, and the driver
 * pays by midnight the day after it. They are not stays bought up front, so
 * they never get `fee` or `rates`. Each zone publishes `vt`, a visit tariff:
 *
 *   {e: 700}
 *     one charge for each entry (Heathrow's Terminal Drop-Off Charge)
 *   {b: [10, 1000], i: [1, 100], m: 30, c: 3000}
 *     up to 10 minutes £10, then £1 for every further minute, at most 30
 *     minutes, never more than £30 (Gatwick)
 *
 * `b` is rising pairs of minutes and pence ("up to b[0] minutes costs
 * b[1]"), `i` an extra `i[1]` pence for every `i[0]` minutes after the last
 * band, `m` the longest visit that can be paid, and `c` the daily cap.
 *
 * The wording is free text, so this reads only what it is sure of. Blue
 * Badge, taxi, overstay and re-entry rows are skipped, and so are bands the
 * team calculated rather than read off the airport's page. Anything else
 * unclear leaves the zone without a tariff, so it is never on sale.
 */

export interface VisitTariff {
  e?: number;
  b?: number[];
  i?: [number, number];
  m?: number;
  c?: number;
}

export const AIRPORT_CODE = "AIR";
const MAX_VISIT_MINUTES = 24 * 60;
const MAX_PENCE = 100_000;

const SKIP = /\b(?:taxis?|overstay|re-?entry|penalty|pcn|black cab)\b/;

function norm(value: string): string {
  return value.toLowerCase().replace(/[‐-―−]/g, "-").replace(/[“”"]/g, "").replace(/\s+/g, " ").trim();
}

type Row =
  | {kind: "entry"; pence: number}
  | {kind: "band"; upTo: number; pence: number; max?: number}
  | {kind: "every"; minutes: number; pence: number; after?: number; max?: number}
  | {kind: "cap"; pence: number}
  | "skip"
  | "unclear";

/* "(max stay 30 minutes)", "(maximum stay 30 minutes)" or a bare "(maximum stay)". */
function stayLimit(s: string): {rest: string; max?: number | "this"} {
  let max: number | "this" | undefined;
  const rest = s.replace(/\s*\(([^()]*)\)/g, (whole, inner: string) => {
    const m = /^max(?:imum)? stay(?: (\d+) minutes?)?$/.exec(inner.trim());
    if (m) {
      max = m[1] ? Number(m[1]) : "this";
      return "";
    }
    // "(per visit)" and "(official: …)" restate the band; they don't change it.
    if (/^per visit$/.test(inner.trim()) || /^official\b/.test(inner.trim())) return "";
    return whole;
  }).trim();
  return {rest, ...(max !== undefined ? {max} : {})};
}

export function parseVisitRow(band: FmppTariffBand): Row {
  if (!confidenceOk(band.confidence)) return "skip";
  const raw = norm(band.duration);
  if (!raw) return "unclear";
  // Only the band's own words: Gatwick's standard row notes that Blue Badges are exempt if pre-registered.
  if (SKIP.test(raw) || isConcession(band.duration, "")) return "skip";
  const pence = band.pricePence;
  if (pence == null || !Number.isSafeInteger(pence) || pence < 0 || pence > MAX_PENCE) return "unclear";
  if (/^maximum daily charge$/.test(raw)) return {kind: "cap", pence};
  const {rest, max} = stayLimit(raw);
  if (/^(?:per entry(?: \/ each visit)?|each visit|per visit)(?: \(up to \d+ minutes?\))?$/.test(rest)) {
    return {kind: "entry", pence};
  }
  const limited = (upTo: number): Row => {
    if (!Number.isSafeInteger(upTo) || upTo < 1 || upTo > MAX_VISIT_MINUTES) return "unclear";
    const m = max === "this" ? upTo : max;
    return {kind: "band", upTo, pence, ...(m !== undefined ? {max: m} : {})};
  };
  let m = /^(?:up to )?(?:\d+ ?- ?)?(\d+) minutes?$/.exec(rest);
  if (m) return limited(Number(m[1]));
  if (/^(?:up to )?(?:\d+ minutes? ?- ?)?1 hour$/.test(rest)) return limited(60);
  m = /^over (\d+) minutes?$/.exec(rest);
  if (m) return typeof max === "number" && max > Number(m[1]) ? limited(max) : "unclear";
  const EACH = "^each (?:additional |extra |further )?";
  m = new RegExp(`${EACH}minute(?: after (?:the first )?(\\d+) minutes?)?(?: thereafter)?$`).exec(rest);
  if (m) {
    return {kind: "every", minutes: 1, pence, ...(m[1] ? {after: Number(m[1])} : {}),
      ...(typeof max === "number" ? {max} : {})};
  }
  m = new RegExp(`${EACH}(\\d+) minutes?(?: thereafter)?$`).exec(rest);
  if (m) {
    return {kind: "every", minutes: Number(m[1]), pence, ...(typeof max === "number" ? {max} : {})};
  }
  return "unclear";
}

/* The zone's visit tariff, or null when any row is unclear or the rows don't make one. */
export function parseVisitTariff(bands: FmppTariffBand[], maxStayMinutes?: number): VisitTariff | null {
  const rows = bands.map(parseVisitRow);
  if (rows.some((row) => row === "unclear")) return null;
  const kept = rows.filter((row): row is Exclude<Row, "skip" | "unclear"> => row !== "skip");
  const entries = kept.filter((row) => row.kind === "entry");
  const steps = kept.filter((row): row is Extract<Row, {kind: "band"}> => typeof row !== "string" && row.kind === "band")
    .sort((a, b) => a.upTo - b.upTo);
  const every = kept.filter((row): row is Extract<Row, {kind: "every"}> => typeof row !== "string" && row.kind === "every");
  const caps = kept.filter((row): row is Extract<Row, {kind: "cap"}> => typeof row !== "string" && row.kind === "cap");
  if (caps.length > 1 || every.length > 1) return null;
  const cap = caps[0]?.pence;
  if (entries.length > 0) {
    // One price for every entry, and nothing else that would change it.
    if (steps.length > 0 || every.length > 0) return null;
    const price = entries[0].pence;
    if (price < 1 || entries.some((row) => row.pence !== price)) return null;
    return {e: price};
  }
  if (steps.length === 0) return null;
  const b: number[] = [];
  for (const [index, step] of steps.entries()) {
    const prev = steps[index - 1];
    if (prev && (step.upTo === prev.upTo || step.pence < prev.pence)) return null;
    b.push(step.upTo, step.pence);
  }
  const last = steps[steps.length - 1];
  const stated = [maxStayMinutes, ...steps.map((s) => s.max), ...every.map((e) => e.max)]
    .filter((v): v is number => typeof v === "number");
  if (stated.some((v) => v !== stated[0])) return null;
  const tariff: VisitTariff = {b};
  if (every.length === 1) {
    const extra = every[0];
    if (extra.after !== undefined && extra.after !== last.upTo) return null;
    if (extra.pence < 1 || stated.length === 0 || stated[0] <= last.upTo) return null;
    tariff.i = [extra.minutes, extra.pence];
    tariff.m = stated[0];
  } else {
    tariff.m = stated.length > 0 ? Math.min(stated[0], last.upTo) : last.upTo;
  }
  if (tariff.m === undefined || tariff.m > MAX_VISIT_MINUTES) return null;
  if (cap !== undefined) {
    if (cap < (b[1] ?? 0)) return null;
    tariff.c = cap;
  }
  return tariff;
}

/* The charge for one visit of `minutes`, in pence, or null when it can't be paid. */
export function visitPrice(vt: VisitTariff, minutes?: number): number | null {
  if (vt.e !== undefined) return vt.e;
  const b = vt.b ?? [];
  const max = vt.m ?? 0;
  if (minutes === undefined || !Number.isSafeInteger(minutes) || minutes < 1 || minutes > max) return null;
  let price: number | null = null;
  for (let index = 0; index < b.length; index += 2) {
    if (minutes <= b[index]) {
      price = b[index + 1];
      break;
    }
  }
  if (price === null) {
    const lastUpTo = b[b.length - 2];
    const lastPence = b[b.length - 1];
    if (!vt.i || lastUpTo === undefined || lastPence === undefined) return null;
    price = lastPence + Math.ceil((minutes - lastUpTo) / vt.i[0]) * vt.i[1];
  }
  return vt.c !== undefined ? Math.min(price, vt.c) : price;
}

function whole(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max ? value : null;
}

/* A stored `vt` the server can price from, or null when it is missing or not well formed. */
export function visitTariffFrom(value: unknown): VisitTariff | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (v.e !== undefined) {
    const e = whole(v.e, 1, MAX_PENCE);
    return e === null || v.b !== undefined || v.i !== undefined ? null : {e};
  }
  const b = v.b;
  if (!Array.isArray(b) || b.length < 2 || b.length % 2 !== 0 || b.length > 64) return null;
  for (let index = 0; index < b.length; index += 2) {
    const upTo = whole(b[index], 1, MAX_VISIT_MINUTES);
    const pence = whole(b[index + 1], 0, MAX_PENCE);
    if (upTo === null || pence === null) return null;
    if (index > 0 && (upTo <= (b[index - 2] as number) || pence < (b[index - 1] as number))) return null;
  }
  const m = whole(v.m, 1, MAX_VISIT_MINUTES);
  if (m === null) return null;
  const tariff: VisitTariff = {b: b as number[], m};
  if (v.i !== undefined) {
    const i = v.i;
    if (!Array.isArray(i) || i.length !== 2) return null;
    const every = whole(i[0], 1, MAX_VISIT_MINUTES);
    const pence = whole(i[1], 1, MAX_PENCE);
    if (every === null || pence === null) return null;
    tariff.i = [every, pence];
  } else if (m > (b[b.length - 2] as number)) {
    return null;
  }
  if (v.c !== undefined) {
    const c = whole(v.c, 1, MAX_PENCE);
    if (c === null) return null;
    tariff.c = c;
  }
  return tariff;
}
