// Personal unsubscribe links. The token is random and stored on the newsletter
// document. It is not derived from the email, and the email is never put in the
// URL. No signing secret: possession of the token is the only authority, and a
// guessed or altered token matches nothing.

export const NEWSLETTER_DOC_PREFIX = "newsletter_";
export const NEWSLETTER_SOURCE = "newsletter";
export const UNSUBSCRIBE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const SITE_ORIGIN = "https://www.ferromaps.com";
export const UNSUBSCRIBE_FUNCTION_NAME = "unsubscribeNewsletter";

const ONE_CLICK_HEADER = "List-Unsubscribe=One-Click";

export function isUnsubscribeToken(value: string): boolean {
  return UNSUBSCRIBE_TOKEN_PATTERN.test(value);
}

export function isNewsletterSignup(id: string, source: unknown): boolean {
  return id.startsWith(NEWSLETTER_DOC_PREFIX) && source === NEWSLETTER_SOURCE;
}

export function newsletterPageLink(token: string): string {
  return `${SITE_ORIGIN}/unsubscribe?t=${encodeURIComponent(token)}`;
}

// What a future send step puts on each newsletter email. functionUrl is the
// deployed HTTP function (Firebase prints it at deploy). The visible link is
// the website page, which only asks for confirmation. The List-Unsubscribe
// URL is the function, which accepts the one-click POST.
export function newsletterMailHeaders(functionUrl: string, token: string): {
  listUnsubscribe: string;
  listUnsubscribePost: string;
  pageLink: string;
} {
  const url = new URL(functionUrl);
  url.searchParams.set("t", token);
  return {
    listUnsubscribe: `<${url.toString()}>`,
    listUnsubscribePost: ONE_CLICK_HEADER,
    pageLink: newsletterPageLink(token),
  };
}

export function newsletterFunctionUrl(projectId: string): string | null {
  if (!/^[a-z0-9-]{6,30}$/.test(projectId)) return null;
  return `https://europe-west2-${projectId}.cloudfunctions.net/${UNSUBSCRIBE_FUNCTION_NAME}`;
}

export type UnsubscribeRow = {id: string; source: unknown};

export type UnsubscribeStore = {
  findByToken(token: string): Promise<UnsubscribeRow[]>;
  delete(id: string): Promise<void>;
};

export async function unsubscribeNewsletterToken(
  store: UnsubscribeStore,
  token: string
): Promise<"removed" | "absent"> {
  if (!isUnsubscribeToken(token)) return "absent";
  const rows = await store.findByToken(token);
  const targets = rows.filter((row) => isNewsletterSignup(row.id, row.source));
  if (targets.length === 0) return "absent";
  for (const row of targets) await store.delete(row.id);
  return "removed";
}

type Query = Record<string, unknown> | undefined;
type Body = Record<string, unknown> | undefined;

function oneString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export type UnsubscribeRequest =
  | {action: "get"; token: string | null}
  | {action: "remove"; token: string; respond: "redirect" | "one-click"}
  | {action: "reject"};

// GET never removes a signup. POST removes only when the browser sent the
// confirm field, or a mail client sent the one-click body. A bare POST of the
// URL does nothing.
export function readUnsubscribeRequest(method: string, query: Query, body: Body): UnsubscribeRequest {
  const verb = method.toUpperCase();
  const queryToken = oneString(query?.t);
  const bodyToken = oneString(body?.t);
  const token = queryToken ?? bodyToken ?? null;
  if (verb === "GET" || verb === "HEAD") {
    return {action: "get", token: token !== null && isUnsubscribeToken(token) ? token : null};
  }
  if (verb !== "POST") return {action: "reject"};
  const oneClick = oneString(body?.["List-Unsubscribe"]) === "One-Click";
  const confirmed = oneString(body?.confirm) === "1";
  if ((oneClick || confirmed) && token !== null && isUnsubscribeToken(token)) {
    return {action: "remove", token, respond: oneClick ? "one-click" : "redirect"};
  }
  return {action: "reject"};
}

export function unsubscribeRedirect(kind: "confirm" | "done" | "invalid", token?: string): string {
  if (kind === "confirm" && token && isUnsubscribeToken(token)) {
    return newsletterPageLink(token);
  }
  if (kind === "invalid") return `${SITE_ORIGIN}/unsubscribe?done=invalid`;
  return `${SITE_ORIGIN}/unsubscribe?done=1`;
}
