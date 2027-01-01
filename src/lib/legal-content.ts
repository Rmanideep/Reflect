export type LegalSection = {
  heading: string;
  paragraphs: string[];
};

export type LegalPageContent = {
  slug: "privacy" | "terms" | "refund" | "contact";
  title: string;
  description: string;
  h1: string;
  lede: string;
  updated: string;
  sections: LegalSection[];
};

export const LEGAL_UPDATED = "1 January 2027";

export const LEGAL_PAGES: LegalPageContent[] = [
  {
    slug: "privacy",
    title: "Privacy Policy",
    description:
      "How Reflect SSB collects, uses, stores, and deletes candidate account, practice, and evaluation data.",
    h1: "Privacy policy",
    lede: "This page explains what Reflect stores when you practise, sit an evaluation, or pay for Pro. It is written for candidates using https://www.reflectssb.in.",
    updated: LEGAL_UPDATED,
    sections: [
      {
        heading: "Who this covers",
        paragraphs: [
          "Reflect SSB is independent practice software for Services Selection Board candidates. It is not affiliated with the Indian Armed Forces, the Services Selection Boards, or DIPR.",
          "If you create an account, this policy applies to the data tied to that account.",
        ],
      },
      {
        heading: "What we collect",
        paragraphs: [
          "Account details: name, email, password hash or Google sign-in identity, gender, attempt status, and target entry. Gender is used to show the matching TAT pictures and SRT wording.",
          "Practice and evaluation work: typed answers, uploaded handwritten sheets, OCR text, PIQ files and PIQ notes, interview answers, lecturette recordings and transcripts, reports, and usage needed to run those features.",
          "Payment records: Razorpay order and payment identifiers, product type, amount, and whether a Pro pass or evaluation credit is active. Card and UPI details are handled by Razorpay, not stored by Reflect.",
          "Technical data: sign-in tokens, basic request logs, and local browser storage used to keep you signed in and to remember interface choices such as weather on the public site.",
        ],
      },
      {
        heading: "How the data is used",
        paragraphs: [
          "We use this data to run practice, screening, interview, lecturette, OCR, reports, billing, password reset, and support.",
          "Answer text, booklet images, PIQ context, and lecturette audio may be sent to AI providers so the product can read handwriting, review a practice set, or generate a report. Those providers process the content to return a result for your account.",
          "We do not sell candidate booklets or reports. We do not publish your answers as sample stories.",
        ],
      },
      {
        heading: "Who else processes data",
        paragraphs: [
          "The website is served on Cloudflare. The API and database run on Render with PostgreSQL. Uploaded media may be stored on Cloudflare R2.",
          "AI work may use Google Gemini, Qwen, or OpenRouter, depending on the task. Payments go through Razorpay. Google Sign-In is used only if you choose it. Email for password reset, reports, or feedback may go through the configured mail provider.",
        ],
      },
      {
        heading: "How long we keep it",
        paragraphs: [
          "Account data, saved answers, reports, and payment records stay until you ask us to delete the account, unless a longer period is required to resolve a payment dispute or a legal request.",
          "You can delete a saved lecturette attempt and its audio from lecturette practice. You can remove an uploaded PIQ from your profile.",
        ],
      },
      {
        heading: "Your choices",
        paragraphs: [
          "You can update profile details in the workspace. You can ask for account deletion through the feedback form after you sign in. Deletion removes the account and associated candidate data from the application database.",
          "Reflect reports are practice aids. They are not official SSB results, and they are not used to recommend or reject you at a board.",
        ],
      },
      {
        heading: "Contact",
        paragraphs: [
          "Privacy questions can be sent from the Contact page, or from the feedback form in the signed-in workspace.",
        ],
      },
    ],
  },
  {
    slug: "terms",
    title: "Terms of Use",
    description:
      "Terms for using Reflect SSB practice, evaluations, Pro, and reports.",
    h1: "Terms of use",
    lede: "These terms apply when you use Reflect SSB at https://www.reflectssb.in. Creating an account means you accept them.",
    updated: LEGAL_UPDATED,
    sections: [
      {
        heading: "What Reflect is",
        paragraphs: [
          "Reflect is practice and self-review software for SSB screening, psychology, interview, and lecturette. Only the board assesses you. Reports, OLQ profiles, and feedback are practice aids, not official results and not a prediction of recommendation.",
          "Reflect is not affiliated with the Indian Armed Forces, the Services Selection Boards, or DIPR.",
        ],
      },
      {
        heading: "Your account",
        paragraphs: [
          "You must give accurate account details and keep your password private. One person should use one account.",
          "You are responsible for the answers, files, and recordings you upload. Do not upload another candidate’s booklet, PIQ, or personal data.",
        ],
      },
      {
        heading: "Acceptable use",
        paragraphs: [
          "Use Reflect to practise and review your own work. Do not attempt to break the service, scrape other users’ data, overload evaluation or OCR jobs, or use the product to generate memorised scripts for the hall.",
          "Do not present a Reflect report as an official SSB assessment.",
        ],
      },
      {
        heading: "Free use, Pro, and evaluations",
        paragraphs: [
          "Practice for the listed tests is free. The first full psychological evaluation is free. Pro is a 30-day pass with the inclusions shown on the pricing page. Extra evaluations are charged at the price shown at checkout.",
          "Payments are one-time. Pro does not auto-renew. Fair-use limits may apply to Pro analyses so the service stays available.",
        ],
      },
      {
        heading: "AI output",
        paragraphs: [
          "Handwriting OCR and written feedback are produced with automated models. They can miss a line, misread handwriting, or give a cautious reading when the evidence is thin.",
          "You remain responsible for how you prepare. Reflect does not guarantee a screening result, conference outcome, or recommendation.",
        ],
      },
      {
        heading: "Availability",
        paragraphs: [
          "We aim to keep practice and reports available. Evaluation, OCR, and AI review can queue or fail when a provider is busy. If a paid evaluation fails to produce a report, contact us so we can restore the credit or complete the run.",
        ],
      },
      {
        heading: "Ending use",
        paragraphs: [
          "You may stop using Reflect at any time and ask for account deletion. We may suspend an account that abuses the service or payment system.",
        ],
      },
      {
        heading: "Contact",
        paragraphs: [
          "Questions about these terms can be sent from the Contact page.",
        ],
      },
    ],
  },
  {
    slug: "refund",
    title: "Refund Policy",
    description:
      "Refund rules for Reflect SSB Pro passes and paid psychological evaluations.",
    h1: "Refund policy",
    lede: "This page covers paid Pro passes and paid full evaluations. Free practice and the first free evaluation are not charges.",
    updated: LEGAL_UPDATED,
    sections: [
      {
        heading: "What you can buy",
        paragraphs: [
          "Pro is a one-time ₹299 pass for 30 days, unless the pricing page shows a different live price. A Pro pass includes the evaluations stated at checkout. Extra evaluations with Pro are ₹49 each while Pro is active.",
          "Without Pro, a further full evaluation is ₹149, unless the pricing page shows a different live price. Checkout uses Razorpay.",
        ],
      },
      {
        heading: "When a refund is available",
        paragraphs: [
          "If a payment succeeds and Reflect cannot unlock the Pro pass or evaluation credit, we will restore access or refund the payment.",
          "If a paid full evaluation fails and no report is produced, we will retry the run or restore the credit. If we cannot complete it, we will refund that evaluation charge.",
          "If you were charged twice for the same order, we will refund the duplicate.",
        ],
      },
      {
        heading: "When a refund is not available",
        paragraphs: [
          "A completed evaluation report is a delivered digital service. We do not refund a finished report because you disagree with the reading, skipped items, or later decide not to use Pro.",
          "A Pro pass that has already been used for practice feedback or an included evaluation is not refunded for unused days.",
          "The first evaluation is free, so there is no charge to refund on that run.",
        ],
      },
      {
        heading: "How to ask",
        paragraphs: [
          "Sign in and send the payment time, amount, and Razorpay payment or order id through the workspace feedback form, or use the Contact page. We review refund requests against the payment record.",
          "Approved refunds go back through Razorpay to the original payment method. Bank or UPI timing depends on the payment provider.",
        ],
      },
    ],
  },
  {
    slug: "contact",
    title: "Contact",
    description:
      "How to contact Reflect SSB about an account, payment, report, privacy request, or product problem.",
    h1: "Contact",
    lede: "Use this page for account, payment, report, privacy, and product questions. Signed-in candidates should send the same note from the workspace feedback form so it stays attached to the account.",
    updated: LEGAL_UPDATED,
    sections: [
      {
        heading: "Signed-in candidates",
        paragraphs: [
          "Open the workspace, use Feedback, and choose the closest category. Include the report id, payment time, or the page that failed.",
          "For a missing report, say whether you typed the battery or uploaded handwritten sheets, and whether the run was the free evaluation, a paid evaluation, or a Pro evaluation.",
        ],
      },
      {
        heading: "If you cannot sign in",
        paragraphs: [
          "Use password reset on the sign-in form first. After you can sign in again, send the original problem through Feedback so it stays attached to the account.",
        ],
      },
      {
        heading: "Privacy and deletion",
        paragraphs: [
          "To ask for a copy of account data or to delete the account, sign in and send that request through Feedback. Account deletion removes the candidate record and associated practice data from the application database.",
        ],
      },
      {
        heading: "What Reflect cannot do",
        paragraphs: [
          "Reflect cannot change an SSB result, contact a board on your behalf, or issue an official psychology assessment. For call-letter, centre, or result questions, use the official SSB or service headquarters channels.",
        ],
      },
    ],
  },
];

export const LEGAL_SLUGS = LEGAL_PAGES.map((page) => page.slug);

export function getLegalPage(slug: string): LegalPageContent | undefined {
  return LEGAL_PAGES.find((page) => page.slug === slug);
}
