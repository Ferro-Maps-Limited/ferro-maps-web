// Reusable newsletter layout. Email clients ignore most CSS, so the structure is
// tables, the colours are inline, and the style block only adjusts dark mode
// and narrow screens. Brand colours match the marketing site (Ferro blue
// #0E9BF7, ink #131515, page #f7f7f7). Web fonts are blocked by Gmail and
// Outlook, so the stack names the site fonts first and then the same UI
// sans-serif the site falls back to.

import {newsletterPageLink} from "./unsubscribe";

export const NEWSLETTER_LOGO_URL = "https://www.ferromaps.com/site/img/logo-bird-96.png";
export const NEWSLETTER_FONT =
  "'Stack Sans Headline', 'Google Sans Flex', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const INK = "#131515";
const INK_2 = "#494d4d";
const PAGE = "#f7f7f7";
const WHITE = "#ffffff";
const ACCENT = "#0E9BF7";
const LINE = "#e8e8e8";
const NOTE_BG = "#eaf6fe";
const NOTE_LINE = "#cfe9fc";
const LINK = "#0b74e0";

export const CONSENT_LINE = "You're getting this because you asked to hear from Ferro Maps.";
export const FOOTER_BRAND = "Ferro Maps";
export const UNSUBSCRIBE_LABEL = "Unsubscribe";

// Fixed example token for dry-run previews and screenshots. It is not stored
// on a signup, so the unsubscribe page treats it as an unknown link.
export const NEWSLETTER_PREVIEW_TOKEN = "newsletterPreviewTokenExample00000000000000";

export type NewsletterButton = {
  label: string;
  href: string;
  tone: "ink" | "accent";
  // Official store badge. When set, the button is this image instead of a
  // coloured pill. PNG only: Gmail and Outlook drop SVG.
  badge?: {src: string; width: number; height: number; alt: string};
};

export type NewsletterBlock =
  | {kind: "paragraph"; text: string}
  | {kind: "note"; text: string}
  | {kind: "buttons"; buttons: readonly NewsletterButton[]};

export type NewsletterIssue = {
  id: string;
  subject: string;
  preheader: string;
  blocks: readonly NewsletterBlock[];
};

export type RenderedNewsletter = {
  subject: string;
  html: string;
  text: string;
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeHttps(href: string): string {
  if (!/^https:\/\/[^\s<>"]+$/.test(href)) {
    throw new Error("A newsletter link must be an https URL.");
  }
  return escapeHtml(href);
}

function buttonColors(tone: NewsletterButton["tone"]): {fill: string; text: string} {
  if (tone === "accent") return {fill: ACCENT, text: WHITE};
  return {fill: INK, text: WHITE};
}

function buttonHtml(button: NewsletterButton, edge: "left" | "right"): string {
  const href = safeHttps(button.href);
  const label = escapeHtml(button.label);
  const {fill, text} = buttonColors(button.tone);
  const padding = edge === "left" ? "0 8px 0 0" : "0 0 0 8px";
  const last = edge === "right" ? " stack-last" : "";
  return `<td class="stack${last}" width="50%" valign="top" style="width:50%;padding:${padding};vertical-align:top;">
                    <!--[if mso]>
                    <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${href}" style="height:48px;v-text-anchor:middle;width:248px;" arcsize="50%" strokecolor="${fill}" fillcolor="${fill}">
                      <w:anchorlock/>
                      <center style="color:${text};font-family:Arial,sans-serif;font-size:16px;font-weight:bold;">${label}</center>
                    </v:roundrect>
                    <![endif]-->
                    <a class="btn" href="${href}" style="background-color:${fill};border-radius:999px;color:${text};display:block;font-family:${NEWSLETTER_FONT};font-size:16px;font-weight:600;line-height:20px;text-align:center;text-decoration:none;padding:14px 16px;mso-hide:all;">${label}</a>
                  </td>`;
}

function blockHtml(block: NewsletterBlock): string {
  if (block.kind === "paragraph") {
    return `<p class="ink" style="margin:0 0 16px;font-family:${NEWSLETTER_FONT};font-size:16px;line-height:1.5;color:${INK};">${escapeHtml(block.text)}</p>`;
  }
  if (block.kind === "note") {
    return `<table role="presentation" class="note" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;background-color:${NOTE_BG};border:1px solid ${NOTE_LINE};border-radius:16px;border-collapse:separate;">
                <tr>
                  <td class="note-text" style="padding:16px 18px;font-family:${NEWSLETTER_FONT};font-size:15px;line-height:1.5;color:${INK};">${escapeHtml(block.text)}</td>
                </tr>
              </table>`;
  }
  if (block.buttons.length > 0 && block.buttons.every((button) => button.badge)) {
    const badgeCells = block.buttons.map((button, index) => {
      const badge = button.badge;
      if (!badge) return "";
      const href = safeHttps(button.href);
      const src = safeHttps(badge.src);
      const pad = index === 0 ? "0" : "0 0 0 12px";
      return `<td valign="middle" style="padding:${pad};vertical-align:middle;">
                    <a href="${href}" style="display:inline-block;text-decoration:none;border:0;"><img src="${src}" width="${badge.width}" height="${badge.height}" alt="${escapeHtml(badge.alt)}" style="display:block;border:0;outline:none;text-decoration:none;width:${badge.width}px;height:${badge.height}px;"></a>
                  </td>`;
    }).join("");
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 8px;">
                <tr>${badgeCells}</tr>
              </table>`;
  }
  const [first, second] = block.buttons;
  const cells = [
    first ? buttonHtml(first, "left") : "",
    second ? buttonHtml(second, "right") : "",
  ].join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 8px;">
                <tr>${cells}</tr>
              </table>`;
}

function blockText(block: NewsletterBlock): string[] {
  if (block.kind === "paragraph" || block.kind === "note") return [block.text];
  return block.buttons.map((button) => `${button.label}: ${button.href}`);
}

const DARK_AND_NARROW = `
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    @media only screen and (max-width: 600px) {
      .container { width: 100% !important; }
      .px { padding-left: 20px !important; padding-right: 20px !important; }
      .headline { font-size: 24px !important; }
      .stack { display: block !important; width: 100% !important; max-width: 100% !important; box-sizing: border-box !important; padding: 0 0 12px 0 !important; }
      .stack-last { padding-bottom: 0 !important; }
      .btn { width: 100% !important; box-sizing: border-box !important; }
    }
    @media (prefers-color-scheme: dark) {
      .page-td { background-color: #101416 !important; }
      .card { background-color: #1a1f22 !important; border-color: #2a3136 !important; }
      .headline, .ink, .brand { color: #f4f6f6 !important; }
      .muted { color: #c5caca !important; }
      .rule { border-color: #2a3136 !important; }
      .note { background-color: #102838 !important; border-color: #1c5578 !important; }
      .note-text { color: #e7f4fc !important; }
      .link { color: #7ec8ff !important; }
    }
    [data-ogsc] .page-td { background-color: #101416 !important; }
    [data-ogsc] .card { background-color: #1a1f22 !important; }
    [data-ogsc] .headline, [data-ogsc] .ink, [data-ogsc] .brand { color: #f4f6f6 !important; }
    [data-ogsc] .muted { color: #c5caca !important; }
    [data-ogsc] .note { background-color: #102838 !important; }
    [data-ogsc] .note-text { color: #e7f4fc !important; }
    [data-ogsc] .link { color: #7ec8ff !important; }
`;

export function renderNewsletter(issue: NewsletterIssue, unsubscribePage: string): RenderedNewsletter {
  const page = safeHttps(unsubscribePage);
  const subject = escapeHtml(issue.subject);
  const preheader = escapeHtml(issue.preheader);
  const blocks = issue.blocks.map((block) => blockHtml(block)).join("\n              ");
  const hiddenPad = "&nbsp;&zwnj;".repeat(12);
  const html = `<!DOCTYPE html>
<html lang="en-GB" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>${subject}</title>
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <![endif]-->
  <style>${DARK_AND_NARROW}</style>
</head>
<body class="page" style="margin:0;padding:0;background-color:${PAGE};">
  <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;color:${PAGE};">${preheader}${hiddenPad}</div>
  <table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${PAGE};margin:0;padding:0;">
    <tr>
      <td class="page-td" align="center" style="background-color:${PAGE};padding:24px 12px;">
        <table role="presentation" class="container card" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:${WHITE};border:1px solid ${LINE};border-radius:20px;border-collapse:separate;">
          <tr>
            <td bgcolor="${ACCENT}" height="6" style="background-color:${ACCENT};font-size:0;line-height:0;height:6px;border-radius:20px 20px 0 0;">&nbsp;</td>
          </tr>
          <tr>
            <td class="px" style="padding:28px 32px 8px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="padding:0 12px 0 0;vertical-align:middle;">
                    <img src="${NEWSLETTER_LOGO_URL}" width="40" height="40" alt="Ferro Maps" style="display:block;border:0;outline:none;text-decoration:none;width:40px;height:40px;border-radius:12px;">
                  </td>
                  <td class="brand" style="vertical-align:middle;font-family:${NEWSLETTER_FONT};font-size:18px;line-height:1.2;font-weight:600;color:${INK};">Ferro Maps</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="px" style="padding:20px 32px 8px;">
              <h1 class="headline" style="margin:0 0 18px;font-family:${NEWSLETTER_FONT};font-size:28px;line-height:1.25;font-weight:600;letter-spacing:-0.01em;color:${INK};">${subject}</h1>
              ${blocks}
            </td>
          </tr>
          <tr>
            <td class="px" style="padding:8px 32px 28px;">
              <table role="presentation" class="rule" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${LINE};">
                <tr>
                  <td style="padding-top:18px;">
                    <p class="brand" style="margin:0 0 8px;font-family:${NEWSLETTER_FONT};font-size:14px;line-height:1.4;font-weight:600;color:${INK};">${FOOTER_BRAND}</p>
                    <p class="muted" style="margin:0;font-family:${NEWSLETTER_FONT};font-size:13px;line-height:1.5;color:${INK_2};">${escapeHtml(CONSENT_LINE)} <a class="link" href="${page}" style="color:${LINK};text-decoration:underline;">${UNSUBSCRIBE_LABEL}</a></p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    ...issue.blocks.flatMap((block) => [...blockText(block), ""]),
    FOOTER_BRAND,
    `${CONSENT_LINE} ${UNSUBSCRIBE_LABEL}: ${unsubscribePage}`,
  ].join("\n").replace(/\n$/, "");

  return {subject: issue.subject, html, text};
}

export function previewUnsubscribePage(): string {
  return newsletterPageLink(NEWSLETTER_PREVIEW_TOKEN);
}
