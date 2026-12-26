import {GeoPoint, Timestamp, type DocumentReference, type Firestore} from "firebase-admin/firestore";

/*
 * Timestamp fields the surge jobs refresh on every run even when the live
 * pin is unchanged. Comparing them would make every 15-minute pass look
 * like a real update and fan the write out to listening apps.
 */
export const STADIUM_VOLATILE_FIELDS = ["fetched_at", "updatedFromSheetAt"] as const;
export const CATEGORY_VOLATILE_FIELDS = ["forecastUpdatedAt"] as const;
export const MIRROR_VOLATILE_FIELDS = ["updatedAt", "forecastUpdatedAt"] as const;
export const SUMMARY_VOLATILE_FIELDS = ["updatedAt"] as const;

const GET_ALL_CHUNK = 100;

function isTimestamp(value: unknown): value is Timestamp {
  return value instanceof Timestamp ||
    (Boolean(value) && typeof value === "object" &&
      typeof (value as {toMillis?: unknown}).toMillis === "function" &&
      typeof (value as {toDate?: unknown}).toDate === "function");
}

function isGeoPoint(value: unknown): value is GeoPoint {
  return value instanceof GeoPoint ||
    (Boolean(value) && typeof value === "object" &&
      typeof (value as {latitude?: unknown}).latitude === "number" &&
      typeof (value as {longitude?: unknown}).longitude === "number" &&
      typeof (value as {isEqual?: unknown}).isEqual === "function");
}

function timestampMillis(value: Timestamp): number {
  return value.toMillis();
}

/* Deep equality for Firestore field values. Timestamps compare by millisecond. */
export function firestoreValuesEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (left == null || right == null) return left === right;
  if (isTimestamp(left) || isTimestamp(right)) {
    return isTimestamp(left) && isTimestamp(right) && timestampMillis(left) === timestampMillis(right);
  }
  if (isGeoPoint(left) || isGeoPoint(right)) {
    return isGeoPoint(left) && isGeoPoint(right) &&
      left.latitude === right.latitude && left.longitude === right.longitude;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    return left.every((item, index) => firestoreValuesEqual(item, right[index]));
  }
  if (typeof left === "object" && typeof right === "object") {
    const leftRecord = left as Record<string, unknown>;
    const rightRecord = right as Record<string, unknown>;
    const keys = new Set([...Object.keys(leftRecord), ...Object.keys(rightRecord)]);
    for (const key of keys) {
      if (!firestoreValuesEqual(leftRecord[key], rightRecord[key])) return false;
    }
    return true;
  }
  return false;
}

/*
 * True when every field this writer would set is already stored. Extra
 * fields on the document, and the volatile stamps in `ignore`, are left out.
 */
export function storedFieldsMatch(
  stored: Record<string, unknown> | undefined,
  next: Record<string, unknown>,
  ignore: readonly string[] = [],
): boolean {
  if (!stored) return false;
  const skip = new Set(ignore);
  for (const key of Object.keys(next)) {
    if (skip.has(key)) continue;
    if (!firestoreValuesEqual(stored[key], next[key])) return false;
  }
  return true;
}

export async function loadDocsById(
  db: Firestore,
  collection: string,
  ids: string[],
): Promise<Map<string, Record<string, unknown> | undefined>> {
  const found = new Map<string, Record<string, unknown> | undefined>();
  const unique = [...new Set(ids.filter((id) => id && !id.includes("/")))];
  for (let offset = 0; offset < unique.length; offset += GET_ALL_CHUNK) {
    const chunk = unique.slice(offset, offset + GET_ALL_CHUNK);
    const refs = chunk.map((id) => db.collection(collection).doc(id));
    const snaps = typeof db.getAll === "function" ?
      await db.getAll(...refs) :
      await Promise.all(refs.map((ref: DocumentReference) => ref.get()));
    for (let index = 0; index < chunk.length; index++) {
      const snap = snaps[index];
      found.set(chunk[index], snap.exists ? snap.data() as Record<string, unknown> : undefined);
    }
  }
  return found;
}
