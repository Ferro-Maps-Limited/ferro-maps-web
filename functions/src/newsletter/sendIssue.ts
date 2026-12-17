// Sends one issue. Dry-run renders a preview and writes nothing. Test sends one
// address. Send walks the eligible recipients and records each delivery so a
// second run skips anyone already marked sent.

import {newsletterMailHeaders, newsletterFunctionUrl} from "./unsubscribe";
import {getNewsletterIssue} from "./issues";
import {
  recipientByEmail,
  selectRecipients,
  type NewsletterRecipient,
  type WaitlistRow,
} from "./recipients";
import {
  NEWSLETTER_PREVIEW_TOKEN,
  renderNewsletter,
  type NewsletterIssue,
} from "./template";

export const CLAIM_LEASE_MS = 10 * 60 * 1000;

export type DeliveryState = {status: "sending" | "sent"; claimedAtMs: number} | null;

export type ClaimResult = "claimed" | "already-sent" | "in-flight";

// A fresh row can be claimed. A sent row is never claimed again. A send that
// is still inside the lease is left alone so two overlapping runs cannot both
// pass. A claim older than the lease is taken again, which is how a crashed
// run is retried.
export function decideClaim(existing: DeliveryState, now: number, leaseMs: number): ClaimResult {
  if (!existing) return "claimed";
  if (existing.status === "sent") return "already-sent";
  if (now - existing.claimedAtMs < leaseMs) return "in-flight";
  return "claimed";
}

export type NewsletterStore = {
  listWaitlist(): Promise<WaitlistRow[]>;
  claimDelivery(
    issueId: string,
    recipientId: string,
    email: string,
    sentBy: string,
    now: number
  ): Promise<ClaimResult>;
  markSent(issueId: string, recipientId: string): Promise<void>;
  releaseClaim(issueId: string, recipientId: string): Promise<void>;
};

export type OutboundMail = {
  to: string;
  subject: string;
  text: string;
  html: string;
  headers: {
    "List-Unsubscribe": string;
    "List-Unsubscribe-Post": string;
  };
};

export type SendMode = "dry-run" | "test" | "send";

export type MailLinks = {
  unsubscribePage: string;
  listUnsubscribe: string;
  listUnsubscribePost: string;
};

export function mailLinks(projectId: string, token: string): MailLinks | null {
  const functionUrl = newsletterFunctionUrl(projectId);
  if (!functionUrl) return null;
  const headers = newsletterMailHeaders(functionUrl, token);
  return {
    unsubscribePage: headers.pageLink,
    listUnsubscribe: headers.listUnsubscribe,
    listUnsubscribePost: headers.listUnsubscribePost,
  };
}

function outbound(issue: NewsletterIssue, to: string, links: MailLinks): OutboundMail {
  const rendered = renderNewsletter(issue, links.unsubscribePage);
  return {
    to,
    subject: rendered.subject,
    text: rendered.text,
    html: rendered.html,
    headers: {
      "List-Unsubscribe": links.listUnsubscribe,
      "List-Unsubscribe-Post": links.listUnsubscribePost,
    },
  };
}

export type DryRunOutcome = {
  ok: true;
  mode: "dry-run";
  issueId: string;
  subject: string;
  recipients: number;
  skippedNewsletter: number;
  preview: {
    text: string;
    html: string;
    listUnsubscribe: string;
    listUnsubscribePost: string;
    unsubscribePage: string;
  };
};

export type TestOutcome = {
  ok: true;
  mode: "test";
  issueId: string;
  subject: string;
  sent: number;
  alreadySent: number;
  inFlight: number;
  failed: number;
  unsubscribeLinked: boolean;
};

export type SendOutcome = {
  ok: true;
  mode: "send";
  issueId: string;
  subject: string;
  recipients: number;
  skippedNewsletter: number;
  sent: number;
  alreadySent: number;
  inFlight: number;
  failed: number;
  failedRecipientIds: string[];
};

export type ExecuteOutcome =
  | DryRunOutcome
  | TestOutcome
  | SendOutcome
  | {ok: false; status: number; error: string};

export type ExecuteInput = {
  issueId: string;
  mode: SendMode;
  to?: string;
  actorUid: string;
  projectId: string;
  store: NewsletterStore;
  sendMail: (mail: OutboundMail) => Promise<void>;
  now?: number;
};

async function deliverOne(
  store: NewsletterStore,
  issue: NewsletterIssue,
  recipient: NewsletterRecipient,
  actorUid: string,
  projectId: string,
  sendMail: (mail: OutboundMail) => Promise<void>,
  now: number
): Promise<"sent" | "already-sent" | "in-flight" | "failed" | "no-project"> {
  const links = mailLinks(projectId, recipient.unsubscribeToken);
  if (!links) return "no-project";
  const claim = await store.claimDelivery(issue.id, recipient.id, recipient.email, actorUid, now);
  if (claim !== "claimed") return claim;
  try {
    await sendMail(outbound(issue, recipient.email, links));
  } catch {
    await store.releaseClaim(issue.id, recipient.id);
    return "failed";
  }
  await store.markSent(issue.id, recipient.id);
  return "sent";
}

export async function executeNewsletterSend(input: ExecuteInput): Promise<ExecuteOutcome> {
  const issue = getNewsletterIssue(input.issueId);
  if (!issue) return {ok: false, status: 404, error: "No newsletter issue with that id."};
  if (!newsletterFunctionUrl(input.projectId)) {
    return {ok: false, status: 500, error: "This function has no project id, so unsubscribe links cannot be built."};
  }
  const now = input.now ?? Date.now();
  const listed = await input.store.listWaitlist();
  const {recipients, skippedNewsletter} = selectRecipients(listed);

  if (input.mode === "dry-run") {
    const links = mailLinks(input.projectId, NEWSLETTER_PREVIEW_TOKEN);
    if (!links) {
      return {ok: false, status: 500, error: "This function has no project id, so unsubscribe links cannot be built."};
    }
    const preview = outbound(issue, "preview@example.com", links);
    return {
      ok: true,
      mode: "dry-run",
      issueId: issue.id,
      subject: preview.subject,
      recipients: recipients.length,
      skippedNewsletter,
      preview: {
        text: preview.text,
        html: preview.html,
        listUnsubscribe: preview.headers["List-Unsubscribe"],
        listUnsubscribePost: preview.headers["List-Unsubscribe-Post"],
        unsubscribePage: links.unsubscribePage,
      },
    };
  }

  if (input.mode === "test") {
    const to = input.to ?? "";
    const linked = recipientByEmail(recipients, to);
    if (!linked) {
      const links = mailLinks(input.projectId, NEWSLETTER_PREVIEW_TOKEN);
      if (!links) {
        return {ok: false, status: 500, error: "This function has no project id, so unsubscribe links cannot be built."};
      }
      try {
        await input.sendMail(outbound(issue, to, links));
      } catch {
        return {ok: false, status: 502, error: "The test email was not sent."};
      }
      return {
        ok: true,
        mode: "test",
        issueId: issue.id,
        subject: issue.subject,
        sent: 1,
        alreadySent: 0,
        inFlight: 0,
        failed: 0,
        unsubscribeLinked: false,
      };
    }
    const result = await deliverOne(
      input.store,
      issue,
      linked,
      input.actorUid,
      input.projectId,
      input.sendMail,
      now
    );
    if (result === "no-project") {
      return {ok: false, status: 500, error: "This function has no project id, so unsubscribe links cannot be built."};
    }
    if (result === "failed") return {ok: false, status: 502, error: "The test email was not sent."};
    return {
      ok: true,
      mode: "test",
      issueId: issue.id,
      subject: issue.subject,
      sent: result === "sent" ? 1 : 0,
      alreadySent: result === "already-sent" ? 1 : 0,
      inFlight: result === "in-flight" ? 1 : 0,
      failed: 0,
      unsubscribeLinked: true,
    };
  }

  let sent = 0;
  let alreadySent = 0;
  let inFlight = 0;
  let failed = 0;
  const failedRecipientIds: string[] = [];
  for (const recipient of recipients) {
    const result = await deliverOne(
      input.store,
      issue,
      recipient,
      input.actorUid,
      input.projectId,
      input.sendMail,
      now
    );
    if (result === "sent") sent += 1;
    else if (result === "already-sent") alreadySent += 1;
    else if (result === "in-flight") inFlight += 1;
    else if (result === "no-project") {
      return {ok: false, status: 500, error: "This function has no project id, so unsubscribe links cannot be built."};
    } else {
      failed += 1;
      failedRecipientIds.push(recipient.id);
    }
  }
  return {
    ok: true,
    mode: "send",
    issueId: issue.id,
    subject: issue.subject,
    recipients: recipients.length,
    skippedNewsletter,
    sent,
    alreadySent,
    inFlight,
    failed,
    failedRecipientIds,
  };
}
