// Who may receive a newsletter. A row has to be a newsletter signup (id prefix
// and source, the same test the unsubscribe function uses) and consentGiven
// has to be the boolean true. Older launch-waitlist rows stay out even when
// they carry an email and a consent flag: those people did not agree to this.

import {isNewsletterSignup, isUnsubscribeToken} from "./unsubscribe";

export type WaitlistRow = {
  id: string;
  email: unknown;
  source: unknown;
  consentGiven: unknown;
  unsubscribeToken: unknown;
};

export type NewsletterRecipient = {
  id: string;
  email: string;
  unsubscribeToken: string;
};

export function isEmailAddress(value: string): boolean {
  if (value.length === 0 || value.length > 320) return false;
  if (/[\s\r\n]/.test(value)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function newsletterRecipient(row: WaitlistRow): NewsletterRecipient | null {
  if (!isNewsletterSignup(row.id, row.source)) return null;
  if (row.consentGiven !== true) return null;
  if (typeof row.email !== "string" || !isEmailAddress(row.email.trim())) return null;
  if (typeof row.unsubscribeToken !== "string" || !isUnsubscribeToken(row.unsubscribeToken)) return null;
  return {id: row.id, email: row.email.trim(), unsubscribeToken: row.unsubscribeToken};
}

export function selectRecipients(rows: readonly WaitlistRow[]): {
  recipients: NewsletterRecipient[];
  skippedNewsletter: number;
} {
  const recipients: NewsletterRecipient[] = [];
  let skippedNewsletter = 0;
  for (const row of rows) {
    const recipient = newsletterRecipient(row);
    if (recipient) {
      recipients.push(recipient);
      continue;
    }
    if (isNewsletterSignup(row.id, row.source)) skippedNewsletter += 1;
  }
  recipients.sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  return {recipients, skippedNewsletter};
}

export function recipientByEmail(
  recipients: readonly NewsletterRecipient[],
  email: string
): NewsletterRecipient | null {
  const wanted = email.trim().toLowerCase();
  return recipients.find((recipient) => recipient.email.toLowerCase() === wanted) ?? null;
}
