// Newsletter opt-in from the iOS and Android apps.
//
// The app writes newsletterPreferences/{uid} with {subscribed, consentText,
// platform, updatedAt}. Only the driver can write their own document (rules),
// and the email always comes from their profile here, never from the app.
//
// subscribed true  → a newsletter row in waitlist (the same shape as the
//                     website form: source "newsletter", consentGiven true,
//                     a fresh unsubscribe token), plus via "app", uid and the
//                     exact wording they agreed to. If that email is already
//                     on the newsletter from the website, the row is reused.
// subscribed false → that row is deleted.
//
// The trigger writes rowId and state back onto the preference. The unsubscribe
// link in the email deletes the row and sets subscribed false, so the switch in
// the app turns off too. Deleting the profile removes both.

import {randomBytes} from "node:crypto";
import {onDocumentDeleted, onDocumentWritten} from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import {FieldValue, getFirestore, type Firestore} from "firebase-admin/firestore";
import {isEmailAddress} from "./recipients";
import {NEWSLETTER_DOC_PREFIX, NEWSLETTER_SOURCE} from "./unsubscribe";

export const PREFERENCES_COLLECTION = "newsletterPreferences";

// Same rule as encodeEmailToDocId in apps/marketing/src/site-bridge.ts, so a
// website signup and an app signup for one address land on one row.
export function newsletterRowId(email: string): string {
  return NEWSLETTER_DOC_PREFIX + email.toLowerCase().replace(/[^a-z0-9]/g, "_");
}

export function newUnsubscribeToken(): string {
  return randomBytes(32).toString("base64url");
}

export type Preference = {
  subscribed?: unknown;
  consentText?: unknown;
  platform?: unknown;
  rowId?: unknown;
  state?: unknown;
};

export type NewRow = {
  email: string;
  consentGiven: true;
  source: typeof NEWSLETTER_SOURCE;
  via: "app";
  uid: string;
  consentText: string;
  platform: string;
  unsubscribeToken: string;
};

export type OptInStore = {
  userEmail(uid: string): Promise<string | null>;
  rowExists(id: string): Promise<boolean>;
  createRow(id: string, row: NewRow): Promise<void>;
  deleteRow(id: string): Promise<void>;
  updatePreference(uid: string, fields: {rowId: string | null; state: string}): Promise<void>;
};

export type SyncResult = "subscribed" | "joined-existing" | "unsubscribed" | "no-email" | "unchanged";

export async function syncNewsletterPreference(
  uid: string,
  preference: Preference | null,
  store: OptInStore,
  makeToken: () => string = newUnsubscribeToken
): Promise<SyncResult> {
  if (!preference) return "unchanged";
  const currentRow = typeof preference.rowId === "string" ? preference.rowId : null;

  if (preference.subscribed === true) {
    const raw = await store.userEmail(uid);
    const email = raw?.trim() ?? "";
    if (!isEmailAddress(email)) {
      if (preference.state === "no-email" && currentRow === null) return "unchanged";
      await store.updatePreference(uid, {rowId: null, state: "no-email"});
      return "no-email";
    }
    const id = newsletterRowId(email);
    if (currentRow === id) return "unchanged";
    // The driver changed their email since they joined: move them over.
    if (currentRow && currentRow !== id) await store.deleteRow(currentRow);
    let result: SyncResult = "joined-existing";
    if (!(await store.rowExists(id))) {
      await store.createRow(id, {
        email,
        consentGiven: true,
        source: NEWSLETTER_SOURCE,
        via: "app",
        uid,
        consentText: typeof preference.consentText === "string" ? preference.consentText.slice(0, 300) : "",
        platform: preference.platform === "android" ? "android" : preference.platform === "ios" ? "ios" : "app",
        unsubscribeToken: makeToken(),
      });
      result = "subscribed";
    }
    await store.updatePreference(uid, {rowId: id, state: "subscribed"});
    return result;
  }

  if (currentRow === null && preference.state === "unsubscribed") return "unchanged";
  if (currentRow) await store.deleteRow(currentRow);
  await store.updatePreference(uid, {rowId: null, state: "unsubscribed"});
  return "unsubscribed";
}

export function firestoreOptInStore(db: Firestore): OptInStore {
  return {
    async userEmail(uid) {
      const snap = await db.collection("users").doc(uid).get();
      const email = snap.get("email");
      return typeof email === "string" ? email : null;
    },
    async rowExists(id) {
      return (await db.collection("waitlist").doc(id).get()).exists;
    },
    async createRow(id, row) {
      // create() fails if a website signup lands at the same moment; the
      // retry then finds the row and reuses it.
      await db.collection("waitlist").doc(id).create({...row, signedUpAt: FieldValue.serverTimestamp()});
    },
    async deleteRow(id) {
      if (!id.startsWith(NEWSLETTER_DOC_PREFIX)) return;
      await db.collection("waitlist").doc(id).delete();
    },
    async updatePreference(uid, fields) {
      await db.collection(PREFERENCES_COLLECTION).doc(uid).set({
        rowId: fields.rowId === null ? FieldValue.delete() : fields.rowId,
        state: fields.state,
        syncedAt: FieldValue.serverTimestamp(),
      }, {merge: true});
    },
  };
}

export const onNewsletterPreferenceWritten = onDocumentWritten(
  {
    document: `${PREFERENCES_COLLECTION}/{uid}`,
    region: "europe-west2",
    retry: true,
    timeoutSeconds: 30,
    memory: "256MiB",
  },
  async (event) => {
    const after = event.data?.after;
    if (!after?.exists) return;
    const uid = event.params.uid;
    const result = await syncNewsletterPreference(uid, after.data() as Preference, firestoreOptInStore(getFirestore()));
    if (result !== "unchanged") logger.info("newsletter preference synced", {uid, result});
  }
);

// A deleted profile takes its newsletter row and preference with it.
export const onNewsletterUserDeleted = onDocumentDeleted(
  {document: "users/{uid}", region: "europe-west2", retry: true, timeoutSeconds: 30, memory: "256MiB"},
  async (event) => {
    const db = getFirestore();
    const ref = db.collection(PREFERENCES_COLLECTION).doc(event.params.uid);
    const snap = await ref.get();
    if (!snap.exists) return;
    const rowId = snap.get("rowId");
    if (typeof rowId === "string" && rowId.startsWith(NEWSLETTER_DOC_PREFIX)) {
      await db.collection("waitlist").doc(rowId).delete();
    }
    await ref.delete();
    logger.info("newsletter preference removed with the profile", {uid: event.params.uid});
  }
);
