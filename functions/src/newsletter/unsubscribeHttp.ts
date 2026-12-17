import {onRequest} from "firebase-functions/v2/https";
import {FieldValue, getFirestore, type Firestore} from "firebase-admin/firestore";
import type {Request, Response} from "express";
import {
  readUnsubscribeRequest,
  unsubscribeNewsletterToken,
  unsubscribeRedirect,
  type UnsubscribeStore,
} from "./unsubscribe";

function storeFor(db: Firestore): UnsubscribeStore {
  return {
    async findByToken(token) {
      const snap = await db.collection("waitlist").where("unsubscribeToken", "==", token).limit(5).get();
      return snap.docs.map((doc) => ({id: doc.id, source: doc.get("source")}));
    },
    async delete(id) {
      // An app signup carries the driver's uid: turn their switch off too.
      const ref = db.collection("waitlist").doc(id);
      const uid = (await ref.get()).get("uid");
      await ref.delete();
      if (typeof uid === "string" && /^[A-Za-z0-9]{1,128}$/.test(uid)) {
        await db.collection("newsletterPreferences").doc(uid).set({
          subscribed: false,
          rowId: FieldValue.delete(),
          state: "unsubscribed",
          syncedAt: FieldValue.serverTimestamp(),
        }, {merge: true});
      }
    },
  };
}

export async function handleUnsubscribe(req: Request, res: Response, store: UnsubscribeStore): Promise<void> {
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  const decision = readUnsubscribeRequest(
    req.method,
    req.query as Record<string, unknown>,
    req.body as Record<string, unknown> | undefined
  );
  if (decision.action === "reject") {
    res.redirect(303, unsubscribeRedirect("invalid"));
    return;
  }
  if (decision.action === "get") {
    res.redirect(302, decision.token ? unsubscribeRedirect("confirm", decision.token) : unsubscribeRedirect("invalid"));
    return;
  }
  await unsubscribeNewsletterToken(store, decision.token);
  if (decision.respond === "one-click") {
    res.status(200).send("");
    return;
  }
  res.redirect(303, unsubscribeRedirect("done"));
}

// Public HTTP function. invoker "public" is applied when this function is
// deployed; nothing here changes IAM now. No secret.
export const unsubscribeNewsletter = onRequest(
  {region: "europe-west2", invoker: "public", cors: false, timeoutSeconds: 15, memory: "256MiB"},
  async (req, res) => {
    await handleUnsubscribe(req, res, storeFor(getFirestore()));
  }
);
