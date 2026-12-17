// Admin HTTP trigger for one newsletter issue. Not a callable: this project
// cannot grant allUsers the invoker role that callables need.
//
// The caller is a Firebase ID token whose custom claim is role "admin" (the
// same claim scripts/set-admin-claim writes). Support accounts are refused.
// Pass the token in Authorization, or in X-Firebase-Authorization when Cloud
// Run is using Authorization for its own identity token.
//
//   POST /sendNewsletterIssue
//   Authorization: Bearer <Firebase ID token>
//   Content-Type: application/json
//   {"issueId":"issue-1","mode":"dry-run"}
//   {"issueId":"issue-1","mode":"test","to":"you@ferromaps.com"}
//   {"issueId":"issue-1","mode":"send"}
//
// Dry-run returns the recipient count and a rendered preview. It does not
// write and it does not send. Test sends one address. Send emails each
// consented newsletter row and records newsletterIssues/{issueId}/deliveries
// so the same person is not sent that issue twice.
//
// invoker is public so a Firebase token can reach the function, the same way
// unsubscribeNewsletter is public. Domain Restricted Sharing may refuse that
// binding at deploy time. If it does, grant roles/run.invoker to the admin
// Google account and send the Firebase token in X-Firebase-Authorization.
// Do not drop the admin check.

import {onRequest} from "firebase-functions/v2/https";
import {defineSecret} from "firebase-functions/params";
import * as logger from "firebase-functions/logger";
import sgMail from "@sendgrid/mail";
import {getAuth} from "firebase-admin/auth";
import {FieldValue, getFirestore, type Firestore, type QueryDocumentSnapshot} from "firebase-admin/firestore";
import type {Request, Response} from "express";
import {isEmailAddress, type WaitlistRow} from "./recipients";
import {
  CLAIM_LEASE_MS,
  decideClaim,
  executeNewsletterSend,
  type ClaimResult,
  type ExecuteOutcome,
  type NewsletterStore,
  type OutboundMail,
} from "./sendIssue";

export const sendgridApiKey = defineSecret("SENDGRID_API_KEY");

// Same sender as sendWaitlistWelcomeEmail.
const FROM_EMAIL = "admin@ferromaps.com";
const FROM_NAME = "Ferro Maps";

const ISSUE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,40}$/;

export type SendRequest =
  | {mode: "dry-run"; issueId: string}
  | {mode: "test"; issueId: string; to: string}
  | {mode: "send"; issueId: string};

export function readSendRequest(body: unknown): {ok: true; request: SendRequest} | {ok: false; error: string} {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {ok: false, error: "Send a JSON object with issueId and mode."};
  }
  const record = body as Record<string, unknown>;
  const issueId = record.issueId;
  const mode = record.mode;
  if (typeof issueId !== "string" || !ISSUE_ID_PATTERN.test(issueId)) {
    return {ok: false, error: "Issue id must be letters, numbers and hyphens."};
  }
  if (mode !== "dry-run" && mode !== "test" && mode !== "send") {
    return {ok: false, error: "Mode must be dry-run, test, or send."};
  }
  const hasTo = typeof record.to === "string" && record.to.trim().length > 0;
  if (mode === "test") {
    if (typeof record.to !== "string" || !isEmailAddress(record.to.trim())) {
      return {ok: false, error: "Test mode needs one email address."};
    }
    return {ok: true, request: {mode: "test", issueId, to: record.to.trim()}};
  }
  if (hasTo) {
    const name = mode === "dry-run" ? "Dry-run" : "A real send";
    return {ok: false, error: `${name} does not take an address. Use test mode to send one email.`};
  }
  if (mode === "dry-run") return {ok: true, request: {mode, issueId}};
  return {ok: true, request: {mode: "send", issueId}};
}

export function firebaseTokenFromHeaders(headers: {
  authorization?: string;
  firebaseAuthorization?: string;
}): string | null {
  const preferred = headers.firebaseAuthorization ?? headers.authorization;
  if (!preferred) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(preferred.trim());
  return match ? match[1] : null;
}

type VerifiedAdmin = {uid: string; role?: unknown};

export type SendDeps = {
  verifyIdToken: (token: string) => Promise<VerifiedAdmin>;
  execute: (request: SendRequest, actorUid: string) => Promise<ExecuteOutcome>;
};

function header(req: Request, name: string): string | undefined {
  const value = req.get(name);
  return typeof value === "string" ? value : undefined;
}

export async function handleSendNewsletter(req: Request, res: Response, deps: SendDeps): Promise<void> {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ok: false, error: "Use POST."});
    return;
  }
  const token = firebaseTokenFromHeaders({
    authorization: header(req, "Authorization"),
    firebaseAuthorization: header(req, "X-Firebase-Authorization"),
  });
  if (!token) {
    res.status(401).json({ok: false, error: "Sign in as an admin."});
    return;
  }
  let admin: VerifiedAdmin;
  try {
    admin = await deps.verifyIdToken(token);
  } catch {
    res.status(401).json({ok: false, error: "Sign in as an admin."});
    return;
  }
  if (admin.role !== "admin" || !admin.uid) {
    res.status(403).json({ok: false, error: "This account is not an admin."});
    return;
  }
  const parsed = readSendRequest(req.body);
  if (!parsed.ok) {
    res.status(400).json({ok: false, error: parsed.error});
    return;
  }
  const outcome = await deps.execute(parsed.request, admin.uid);
  if (!outcome.ok) {
    res.status(outcome.status).json({ok: false, error: outcome.error});
    return;
  }
  res.status(200).json(outcome);
}

function timestampMillis(value: unknown): number {
  if (value && typeof value === "object" && "toMillis" in value) {
    const toMillis = (value as {toMillis?: unknown}).toMillis;
    if (typeof toMillis === "function") return (toMillis as () => number).call(value);
  }
  return 0;
}

export function firestoreNewsletterStore(db: Firestore): NewsletterStore {
  return {
    async listWaitlist() {
      const rows: WaitlistRow[] = [];
      const pageSize = 500;
      let last: QueryDocumentSnapshot | undefined;
      for (;;) {
        let query = db.collection("waitlist")
          .select("email", "source", "consentGiven", "unsubscribeToken")
          .limit(pageSize);
        if (last) query = query.startAfter(last);
        const snap = await query.get();
        for (const doc of snap.docs) {
          rows.push({
            id: doc.id,
            email: doc.get("email"),
            source: doc.get("source"),
            consentGiven: doc.get("consentGiven"),
            unsubscribeToken: doc.get("unsubscribeToken"),
          });
        }
        if (snap.size < pageSize) break;
        last = snap.docs[snap.docs.length - 1];
      }
      return rows;
    },
    async claimDelivery(issueId, recipientId, email, sentBy, now) {
      const ref = db.collection("newsletterIssues").doc(issueId).collection("deliveries").doc(recipientId);
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const existing = snap.exists ? {
          status: (snap.get("status") === "sent" ? "sent" : "sending") as "sent" | "sending",
          claimedAtMs: timestampMillis(snap.get("claimedAt")),
        } : null;
        const decision: ClaimResult = decideClaim(existing, now, CLAIM_LEASE_MS);
        if (decision !== "claimed") return decision;
        tx.set(ref, {
          status: "sending",
          email,
          sentBy,
          issueId,
          recipientId,
          claimedAt: FieldValue.serverTimestamp(),
        });
        return "claimed";
      });
    },
    async markSent(issueId, recipientId) {
      const ref = db.collection("newsletterIssues").doc(issueId).collection("deliveries").doc(recipientId);
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists || snap.get("status") === "sent") return;
        tx.update(ref, {status: "sent", sentAt: FieldValue.serverTimestamp()});
      });
    },
    async releaseClaim(issueId, recipientId) {
      const ref = db.collection("newsletterIssues").doc(issueId).collection("deliveries").doc(recipientId);
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists || snap.get("status") !== "sending") return;
        tx.delete(ref);
      });
    },
  };
}

export function newsletterProjectId(): string {
  return process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || "";
}

export async function sendWithSendGrid(mail: OutboundMail): Promise<void> {
  sgMail.setApiKey(sendgridApiKey.value());
  await sgMail.send({
    from: {email: FROM_EMAIL, name: FROM_NAME},
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
    headers: mail.headers,
    trackingSettings: {
      clickTracking: {enable: false, enableText: false},
      openTracking: {enable: false},
      subscriptionTracking: {enable: false},
    },
    categories: ["newsletter"],
  });
}

export const sendNewsletterIssue = onRequest(
  {
    region: "europe-west2",
    invoker: "public",
    cors: false,
    timeoutSeconds: 540,
    memory: "256MiB",
    maxInstances: 1,
    concurrency: 1,
    secrets: [sendgridApiKey],
  },
  async (req, res) => {
    const db = getFirestore();
    await handleSendNewsletter(req, res, {
      verifyIdToken: async (token) => {
        const decoded = await getAuth().verifyIdToken(token, true);
        return {uid: decoded.uid, role: decoded.role};
      },
      execute: async (request, actorUid) => {
        const outcome = await executeNewsletterSend({
          issueId: request.issueId,
          mode: request.mode,
          to: request.mode === "test" ? request.to : undefined,
          actorUid,
          projectId: newsletterProjectId(),
          store: firestoreNewsletterStore(db),
          sendMail: sendWithSendGrid,
        });
        if (outcome.ok) {
          logger.info("sendNewsletterIssue finished", {
            issueId: outcome.issueId,
            mode: outcome.mode,
            actorUid,
          });
        }
        return outcome;
      },
    });
  }
);
