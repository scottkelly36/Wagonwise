import type { Pitch, ProspectDto, SendEmailRequest } from '@wagonwise/contracts/sales';
import {
  renderSalesEmail,
  SALES_EMAIL_PROBLEMS,
  type RenderedSalesEmail,
} from '@wagonwise/contracts/sales-email-layout';

/**
 * Drafts of the emails WagonWise sends to hauliers, filled in from what the sales notebook already holds about a firm. It only
 * writes text: nothing is sent from here, and the owner reads, edits and sends each one from their own mail. The wording is the
 * owner's "Outreach messages" page, with the rules from `docs/sales-playbook.md` (who you are, how you found them, a way to say no).
 */

export const DRAFT_KINDS = ['cold', 'listening', 'week', 'month', 'demo'] as const;
export type DraftKind = (typeof DRAFT_KINDS)[number];

export const DRAFT_LABELS: Record<DraftKind, string> = {
  cold: 'First email (selling, once the stores are live)',
  listening: 'Listening invitation (no pitch)',
  week: 'Follow-up after about a week',
  month: 'Last follow-up after about a month',
  demo: 'After a demo',
};

export const PROBLEMS = SALES_EMAIL_PROBLEMS;
export type Problem = (typeof PROBLEMS)[number];

export const PROBLEM_LABELS: Record<Problem, string> = {
  checks: 'Walk-round checks',
  dates: 'MOT and inspection dates',
  chasing: 'Chasing drivers for job updates',
  profit: 'What each job makes',
};

export const FOUND_OPTIONS = [
  'on your website',
  'on the public register of operator licence holders',
  'on LinkedIn',
  'through a mutual contact',
] as const;
export type Found = (typeof FOUND_OPTIONS)[number];

export const FOUND_LABELS: Record<Found, string> = {
  'on your website': 'On their website',
  'on the public register of operator licence holders': 'On the public operator licence register',
  'on LinkedIn': 'On LinkedIn',
  'through a mutual contact': 'Through a mutual contact',
};

const PAGE = 'https://wagon-wise.co.uk/for-hauliers/';

const PROBLEM_TEXT: Record<
  Problem,
  { topic: string; short: string; subject: string; bullet: string }
> = {
  checks: {
    topic: 'walk-round checks',
    short: 'walk-round checks',
    subject: 'walk-round checks without the paper',
    bullet: '**Walk-round checks on the phone**, with any defect sent straight to the office',
  },
  dates: {
    topic: 'MOT and inspection dates',
    short: 'MOT and inspection dates',
    subject: 'never miss an MOT date again',
    bullet:
      '**MOT and inspection dates** for every vehicle in one place, with an email when one is due',
  },
  chasing: {
    topic: 'job updates',
    short: 'where each job has got to',
    subject: 'see where every job is, without the phone calls',
    bullet: '**Live jobs and proof of delivery**, with the photo on the same screen',
  },
  profit: {
    topic: 'what each job makes',
    short: 'what each job makes',
    subject: 'what does each of your jobs really make?',
    bullet: '**What each job makes**, once fuel and wages are taken off',
  },
};

/** What a firm gets, the problem it feels first at the top. Each line is a thing the product does today. */
const ROUTES_BULLET =
  '**Routes planned for the lorry**: its height, width and weight, with hazards reported by other drivers';
const bulletsFor = (problem: Problem): string =>
  [
    ...[problem, ...PROBLEMS.filter((p) => p !== problem)].map((p) => PROBLEM_TEXT[p].bullet),
    ROUTES_BULLET,
  ]
    .map((line) => `- ${line}`)
    .join('\n');

/** The problem to lead with when the firm's last logged pitch was `pitch`; walk-round checks when there is none. */
export function problemFor(pitch: Pitch | undefined): Problem {
  switch (pitch) {
    case 'maintenance':
      return 'dates';
    case 'proof_of_delivery':
    case 'jobs':
      return 'chasing';
    case 'fuel_costs':
      return 'profit';
    default:
      return 'checks';
  }
}

/** The first word of the contact person's name, if there is one. */
export function firstNameOf(contactPerson: string | undefined): string | undefined {
  const first = contactPerson?.trim().split(/\s+/)[0];
  return first === undefined || first === '' ? undefined : first;
}

/** Why no email should be written to this firm, or `undefined` if one may be. The same rules as the firm's contact hint. */
export function emailBlockedReason(firm: ProspectDto): string | undefined {
  if (firm.stage === 'do_not_contact')
    return 'They asked not to be contacted. Do not write to them.';
  if (firm.legalForm === 'sole_trader_or_partnership') {
    return 'A sole trader or partnership: phone only. Do not cold email.';
  }
  return undefined;
}

export interface DraftSettings {
  readonly kind: DraftKind;
  readonly problem: Problem;
  readonly found: Found;
  /** Both app stores are live, which changes how the app is described. */
  readonly storesLive: boolean;
  /** The owner's own number for the signature; left out when empty. */
  readonly phone: string;
}

/** The words an owner reads and edits. The headline, signature and company footer are added when it is shown or sent (`lookFor`). */
export interface Draft {
  readonly subject: string;
  readonly body: string;
}

const availability = (live: boolean): string =>
  live
    ? 'The driver app is free on Google Play and the App Store.'
    : 'The driver app is in testing on Android now, and the Google Play and App Store versions are coming.';

const optOut = (found: Found): string =>
  `I found your details ${found}. If you would rather I did not get in touch again, just reply “no thanks” and I will not.`;

const WHO = 'I\u2019m Scott, CEO of WagonWise, a small software company in Hexham.';

/** The email for a firm and a kind, filled in. Square brackets mark what only the owner knows (a day, what a demo covered). */
export function draftEmail(firm: ProspectDto, settings: DraftSettings): Draft {
  const first = firstNameOf(firm.contactPerson);
  const hi = `Hi ${first ?? 'there'},`;
  const p = PROBLEM_TEXT[settings.problem];

  switch (settings.kind) {
    case 'listening':
      return {
        subject: `${first === undefined ? '' : `${first}, `}15 minutes of your time?`,
        body: [
          hi,
          `${WHO} I\u2019m building a fleet dashboard and a free driver app for UK haulage firms.`,
          `I\u2019m trying to learn how firms like ${firm.name} handle ${p.short} and a few related things. I\u2019m not selling anything: a 15-minute phone call, whenever suits you, would help me a lot, and I will share what I learn from other firms.`,
          'If now is not a good time, no problem at all.',
          optOut(settings.found),
        ].join('\n\n'),
      };
    case 'cold':
      return {
        subject:
          first === undefined
            ? `${p.subject[0]?.toUpperCase() ?? ''}${p.subject.slice(1)}`
            : `${first}, ${p.subject}`,
        body: [
          hi,
          `${WHO} We\u2019ve built a fleet dashboard and a free driver app for UK haulage firms. ${availability(settings.storesLive)}`,
          `**What ${firm.name} gets:**`,
          bulletsFor(settings.problem),
          'There is nothing to fit in the cab: your drivers use the phone they already carry.',
          '**Founding firms get their first three months free**, and I set everything up around how you already work. Give me 15 minutes on a call, on example data, and you will know whether it is for you.',
          PAGE,
          'Or just reply with a day that suits you.',
          optOut(settings.found),
        ].join('\n\n'),
      };
    case 'week':
      return {
        subject: `Re: a quick question about ${p.topic}`,
        body: [
          `${hi} a quick nudge in case my note about ${p.topic} got buried. If it is not a problem for you, no worries and I will leave you alone. If it is, the 15-minute demo offer stands, and founding firms still get their first three months free.`,
        ].join('\n\n'),
      };
    case 'month':
      return {
        subject: `Re: a quick question about ${p.topic}`,
        body: [
          `${hi} last note from me. ${availability(settings.storesLive)} If ${p.topic} is ever on your list, this is where to look:`,
          PAGE,
          'I will not write again unless you reply.',
        ].join('\n\n'),
      };
    case 'demo':
      return {
        subject: `Thanks${first === undefined ? '' : `, ${first}`}: what we covered and next steps`,
        body: [
          hi,
          'Thanks for your time today. We covered [what you showed, one line each].',
          "The terms for founding firms: **three free months** while we set it up around how you work, then **£10 per vehicle per month**, with at least 30 days' notice of any price change. The driver app is free. I will put this in writing before you start.",
          availability(settings.storesLive),
          'A good first step is two or three vehicles. Shall we set up a call on [date] to add them and your drivers?',
        ].join('\n\n'),
      };
  }
}

/** What gives an email its headline, strip and signature number: sent with the words so the portal and core render the same email. */
export function lookFor(settings: DraftSettings): NonNullable<SendEmailRequest['look']> {
  const phone = settings.phone.trim();
  return {
    problem: settings.problem,
    storesLive: settings.storesLive,
    ...(phone === '' ? {} : { phone }),
  };
}

/** The whole email as it will go: the branded HTML for the preview, and the plain text for Copy and the mail app. */
export function renderDraft(draft: Draft, settings: DraftSettings): RenderedSalesEmail {
  return renderSalesEmail({ kind: settings.kind, body: draft.body, look: lookFor(settings) });
}

/** A link that opens the owner's own mail app with the draft ready to read and send. Nothing is sent by following it. */
export function mailtoLink(to: string, draft: Draft): string {
  return `mailto:${encodeURIComponent(to.trim()).replace(/%40/g, '@')}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`;
}

/** Why core would not send, in words for the person pressing Send. `detail` is core's `reason` or `field`. */
export function sendRefusalMessage(tag: string, detail: string | undefined): string {
  switch (tag) {
    case 'NotConfigured':
      return 'Sending is not switched on yet. Copy the email or open it in your mail app.';
    case 'OptedOut':
      return 'They asked not to be contacted. Nothing was sent.';
    case 'DailyCapReached':
      return 'You have reached the daily limit for sales emails. Try again tomorrow. Nothing was sent.';
    case 'SendFailed':
      return 'The mail server did not take the email, so nothing was sent or logged. Try again in a minute.';
    case 'InvalidEmail':
      return (
        {
          subject: 'Add a subject. Nothing was sent.',
          body: 'The email is empty. Nothing was sent.',
          placeholder: 'There is still a [bracket] to fill in. Nothing was sent.',
          opt_out:
            'A first email must say how to say no: keep the line that says "If you would rather I did not get in touch again…". Nothing was sent.',
        }[detail ?? ''] ?? 'Check the email. Nothing was sent.'
      );
    case 'NotAllowed':
      return (
        {
          not_a_limited_company:
            'Only limited companies may be cold emailed. A sole trader or partnership is phone only.',
          no_email: 'There is no valid mailbox saved for this firm. Add one with Edit details.',
          not_interested: 'They said they are not interested. Nothing was sent.',
          already_emailed: 'A first email has already gone to them. Send a follow-up instead.',
          no_first_email: 'There is no first email to follow up. Send the first email first.',
          they_replied:
            'They have replied, so a follow-up would be a nuisance. Reply to them yourself.',
          already_followed_up:
            'That follow-up has already gone to them. Nothing more is sent by the notebook.',
          too_soon: 'An email went to them in the last six days. Wait a little longer.',
          no_conversation_yet:
            'This email is for a firm you have already talked to. Log the conversation first.',
          busy: 'An email to them is already being sent.',
        }[detail ?? ''] ?? 'This firm cannot be emailed now. Nothing was sent.'
      );
    default:
      return 'The email could not be sent. Nothing was sent.';
  }
}

/** A bracket left in the words, such as "[date]": core refuses it, so the button says so first. */
export const hasPlaceholder = (text: string): boolean => /\[[^\]\n]+\]/.test(text);
