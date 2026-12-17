// Newsletter sends from the admin dashboard. The browser cannot call the
// sendNewsletterIssue HTTP function (this project's organisation does not
// allow public Cloud Run invokers), so the dashboard writes a request
// document instead, the same way the payments desk does. Firestore rules let
// only an admin create one; this trigger checks the admin claim again, runs
// the same executeNewsletterSend the HTTP function runs, and writes the
// outcome back onto the request for the page to show.
//
//   newsletterSendRequests/{id}
//     {requestedBy, issueId, mode: "dry-run" | "test" | "send", to?, status: "pending", createdAt}
//   → status "running", then "done" with result, or "failed" with error.

import {onDocumentCreated} from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import {getAuth} from "firebase-admin/auth";
import {FieldValue, getFirestore, type DocumentReference} from "firebase-admin/firestore";
import {
  firestoreNewsletterStore,
  newsletterProjectId,
  readSendRequest,
  sendWithSendGrid,
  sendgridApiKey,
  type SendRequest,
} from "./sendHttp";
import {executeNewsletterSend, type ExecuteOutcome} from "./sendIssue";

export type RequestDeps = {
  isAdmin: (uid: string) => Promise<boolean>;
  execute: (request: SendRequest, actorUid: string) => Promise<ExecuteOutcome>;
};

export type RequestResult =
  | {status: "done"; result: Record<string, unknown>}
  | {status: "failed"; error: string};

export async function runNewsletterRequest(
  data: Record<string, unknown>,
  deps: RequestDeps
): Promise<RequestResult> {
  const requestedBy = data.requestedBy;
  if (typeof requestedBy !== "string" || requestedBy.length === 0) {
    return {status: "failed", error: "The request has no admin on it."};
  }
  if (!(await deps.isAdmin(requestedBy))) {
    return {status: "failed", error: "This account is not an admin."};
  }
  const body: Record<string, unknown> = {issueId: data.issueId, mode: data.mode};
  if (data.to !== undefined) body.to = data.to;
  const parsed = readSendRequest(body);
  if (!parsed.ok) return {status: "failed", error: parsed.error};
  const outcome = await deps.execute(parsed.request, requestedBy);
  if (!outcome.ok) return {status: "failed", error: outcome.error};
  const result: Record<string, unknown> = {...outcome};
  delete result.ok;
  return {status: "done", result};
}

// Moves pending → running once, so a redelivered event never sends twice.
async function claimRequest(ref: DocumentReference): Promise<Record<string, unknown> | null> {
  return getFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get("status") !== "pending") return null;
    tx.update(ref, {status: "running", startedAt: FieldValue.serverTimestamp()});
    return snap.data() ?? null;
  });
}

export const onNewsletterSendRequest = onDocumentCreated(
  {
    document: "newsletterSendRequests/{requestId}",
    region: "europe-west2",
    retry: false,
    timeoutSeconds: 540,
    memory: "256MiB",
    maxInstances: 1,
    concurrency: 1,
    secrets: [sendgridApiKey],
  },
  async (event) => {
    const snapshot = event.data;
    if (!snapshot) return;
    const data = await claimRequest(snapshot.ref);
    if (!data) return;
    let outcome: RequestResult;
    try {
      outcome = await runNewsletterRequest(data, {
        isAdmin: async (uid) => {
          const user = await getAuth().getUser(uid);
          return user.customClaims?.role === "admin";
        },
        execute: async (request, actorUid) => {
          return executeNewsletterSend({
            issueId: request.issueId,
            mode: request.mode,
            to: request.mode === "test" ? request.to : undefined,
            actorUid,
            projectId: newsletterProjectId(),
            store: firestoreNewsletterStore(getFirestore()),
            sendMail: sendWithSendGrid,
          });
        },
      });
    } catch (error) {
      logger.error("onNewsletterSendRequest failed", {requestId: snapshot.id, error: String(error)});
      outcome = {status: "failed", error: "The newsletter request failed. Nothing more was sent."};
    }
    await snapshot.ref.update({
      ...outcome,
      finishedAt: FieldValue.serverTimestamp(),
    });
    logger.info("onNewsletterSendRequest finished", {
      requestId: snapshot.id,
      status: outcome.status,
      mode: data.mode,
      issueId: data.issueId,
    });
  }
);
