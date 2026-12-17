// Approved issue copy. The sentences below are the wording the owner signed off.
// A later issue adds another entry and reuses renderNewsletter. It does not
// edit this one.

import type {NewsletterIssue} from "./template";

export const APPLE_STORE_URL = "https://apps.apple.com/app/id6783352319";
export const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.ferromaps.android";
// Official badges as PNG, served by the marketing site.
export const APP_STORE_BADGE_URL = "https://www.ferromaps.com/site/assets/badges/app-store-en-gb.png";
export const GOOGLE_PLAY_BADGE_URL = "https://www.ferromaps.com/site/assets/badges/google-play-en-email.png";

const ISSUE_1: NewsletterIssue = {
  id: "issue-1",
  subject: "Find a car park, see the price, pay in Ferro",
  preheader: "Between jobs, parking shouldn't mean hunting for change or a different app for every car park.",
  blocks: [
    {kind: "paragraph", text: "Hi,"},
    {
      kind: "paragraph",
      text: "Between jobs, parking shouldn't mean hunting for change or a different app for every car park.",
    },
    {
      kind: "paragraph",
      text: "In Ferro Maps, tap P to see the three nearest checked car parks. Each one shows who can park, when, and the price right now. Pay for your stay straight from the app, and Ferro pays the car park for you. You pay the parking price plus a £1.60 Ferro fee, and your receipt comes by email.",
    },
    {
      kind: "note",
      text: "Signs at the car park always take priority, so check them before you park.",
    },
    {
      kind: "buttons",
      buttons: [
        {
          label: "Download for iPhone",
          href: APPLE_STORE_URL,
          tone: "ink",
          badge: {src: APP_STORE_BADGE_URL, width: 120, height: 40, alt: "Download on the App Store"},
        },
        {
          label: "Get it on Android",
          href: PLAY_STORE_URL,
          tone: "accent",
          badge: {src: GOOGLE_PLAY_BADGE_URL, width: 134, height: 40, alt: "Get it on Google Play"},
        },
      ],
    },
  ],
};

const ISSUES: Readonly<Record<string, NewsletterIssue>> = {
  "issue-1": ISSUE_1,
};

export function getNewsletterIssue(issueId: string): NewsletterIssue | null {
  return ISSUES[issueId] ?? null;
}
