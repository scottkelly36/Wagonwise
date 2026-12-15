import { renderSalesEmail, type SalesEmailLook } from '@wagonwise/contracts/sales-email-layout';
import { err, ok, type Result, type TaggedError } from '../../../shared/result.js';
import {
  isOptedOut,
  PIPELINE,
  type Prospect,
  type ProspectId,
  type SalesEntry,
} from '../domain/sales.js';
import type { SalesMailer } from './ports.js';
import {
  addEntry,
  type Forbidden,
  type NotFound,
  type OptedOut,
  type SalesDeps,
  type StaffCaller,
} from './sales.js';

export const EMAIL_KINDS = ['cold', 'listening', 'week', 'month', 'demo'] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

/** The mailbox is not set up (no Zoho user and password in core's settings): the Send button is off. */
export type NotConfigured = TaggedError<'NotConfigured'>;
/** Why this firm may not be emailed (or not yet). Each is a rule from the sales playbook, enforced here and not left to care. */
export interface NotAllowed extends TaggedError<'NotAllowed'> {
  readonly reason:
    | 'not_a_limited_company' // sole traders and partnerships are phoned, never cold-emailed (PECR)
    | 'no_email'
    | 'not_interested'
    | 'already_emailed' // a first email has gone; only a follow-up may
    | 'no_first_email' // a follow-up needs a first email to follow
    | 'they_replied' // a follow-up to someone who has answered is a nuisance
    | 'already_followed_up' // one of each follow-up
    | 'too_soon' // not twice within six days
    | 'no_conversation_yet' // "after a demo" is for a firm already talking to us
    | 'busy'; // the same firm's email is already being sent
}
/** What is wrong with the words themselves. */
export interface InvalidEmail extends TaggedError<'InvalidEmail'> {
  readonly field: 'subject' | 'body' | 'placeholder' | 'opt_out';
}
export type DailyCapReached = TaggedError<'DailyCapReached'>;
/** The mail server did not take the message. Nothing was sent and nothing was logged. */
export type SendFailed = TaggedError<'SendFailed'>;

export interface SendEmailDeps extends SalesDeps {
  readonly mailer: SalesMailer | undefined;
  /** The most sales emails in any 24 hours. */
  readonly dailyCap: number;
}

export interface SendEmailInput {
  readonly kind: EmailKind;
  readonly subject: string;
  readonly body: string;
  readonly pitch?: string | undefined;
  /** The headline, strip and signature number: see `sales-email-layout.ts` in the contracts package. */
  readonly look?: SalesEmailLook | undefined;
}

export interface SentEmail {
  readonly prospect: Prospect;
  /** Missing when the email went but writing it to the log failed. */
  readonly entry: SalesEntry | undefined;
  readonly sentToday: number;
  readonly dailyCap: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** A follow-up is for a firm that has not answered. "About seven days" in the playbook; six so a Monday email gets a Monday nudge. */
const MIN_GAP_DAYS = 6;
const EMAIL_PATTERN = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
/** A bracket left in the words, such as "[date]": the demo draft has some for a person to fill in. */
const PLACEHOLDER = /\[[^\]\n]+\]/;
/** What the playbook requires every first email to say: who is writing is in the words; this is the way to say no. */
const OPT_OUT = /get in touch again/i;

/** How a sent email is written in the log, so a later follow-up can tell which kind has already gone. */
const noteFor = (kind: EmailKind, subject: string): string =>
  `Email (${kind}): ${subject}`.slice(0, 1000);
const kindOf = (entry: SalesEntry): EmailKind | 'other' => {
  const match = /^Email \((\w+)\):/.exec(entry.note ?? '');
  const found = EMAIL_KINDS.find((k) => k === match?.[1]);
  return found ?? 'other';
};
const isSentEmail = (entry: SalesEntry): boolean =>
  entry.how === 'email' && entry.result === 'sent';

const addDays = (from: Date, days: number): string =>
  new Date(from.getTime() + days * DAY_MS).toISOString().slice(0, 10);

/** The sends in progress, so a double press cannot send one email twice before the first is logged. */
const sending = new Set<string>();

/** Whether this firm may be sent this kind of email now, from the firm and its log. Pure. */
export function checkMayEmail(
  firm: Prospect,
  entries: readonly SalesEntry[],
  kind: EmailKind,
  now: Date,
): NotAllowed | undefined {
  const refuse = (reason: NotAllowed['reason']): NotAllowed => ({ tag: 'NotAllowed', reason });
  if (firm.stage === 'not_interested') return refuse('not_interested');
  if (firm.email === undefined || !EMAIL_PATTERN.test(firm.email)) return refuse('no_email');
  const sent = entries.filter(isSentEmail).sort((a, b) => b.at.getTime() - a.at.getTime());
  const rank = (PIPELINE as readonly string[]).indexOf(firm.stage);
  const talking = rank >= (PIPELINE as readonly string[]).indexOf('conversation');

  if (kind === 'demo') {
    // Someone we are already talking to, so the limited-company rule for cold email does not apply to them.
    if (!talking) return refuse('no_conversation_yet');
    return undefined;
  }
  if (firm.legalForm !== 'limited') return refuse('not_a_limited_company');
  if (sent[0] !== undefined && now.getTime() - sent[0].at.getTime() < MIN_GAP_DAYS * DAY_MS) {
    return refuse('too_soon');
  }
  if (kind === 'cold' || kind === 'listening') {
    return sent.length > 0 ? refuse('already_emailed') : undefined;
  }
  // A follow-up.
  if (sent.length === 0) return refuse('no_first_email');
  if (rank >= (PIPELINE as readonly string[]).indexOf('replied')) return refuse('they_replied');
  if (sent.some((e) => kindOf(e) === kind)) return refuse('already_followed_up');
  return undefined;
}

/** Checks the words: something to say, no bracket left to fill in, and the way to say no in a first email. */
export function checkWords(input: SendEmailInput): InvalidEmail | undefined {
  if (input.subject.trim() === '') return { tag: 'InvalidEmail', field: 'subject' };
  if (input.body.trim() === '') return { tag: 'InvalidEmail', field: 'body' };
  // The number goes into the signature, which no one reads in the box, so it is held to the same rule as the words.
  if (
    PLACEHOLDER.test(input.subject) ||
    PLACEHOLDER.test(input.body) ||
    PLACEHOLDER.test(input.look?.phone ?? '')
  ) {
    return { tag: 'InvalidEmail', field: 'placeholder' };
  }
  if ((input.kind === 'cold' || input.kind === 'listening') && !OPT_OUT.test(input.body)) {
    return { tag: 'InvalidEmail', field: 'opt_out' };
  }
  return undefined;
}

/**
 * Sends one sales email to a firm's saved mailbox from WagonWise's own Zoho mailbox, and logs it (stage "contacted", a next step
 * in a week). Everything the sales playbook says about who may be emailed is checked here before anything leaves: limited
 * companies only, nothing to a firm that opted out, one first email, follow-ups only to a firm that has not answered and at most
 * one of each, never twice within six days, at most `dailyCap` in 24 hours, no leftover [brackets], and the way to say no in a
 * first email. The mail server is asked last: if it refuses, nothing is logged. WagonWise staff only.
 */
export async function sendSalesEmail(
  deps: SendEmailDeps,
  caller: StaffCaller,
  prospectId: ProspectId,
  input: SendEmailInput,
): Promise<
  Result<
    SentEmail,
    | Forbidden
    | NotFound
    | OptedOut
    | NotConfigured
    | NotAllowed
    | InvalidEmail
    | DailyCapReached
    | SendFailed
  >
> {
  if (caller.kind !== 'platform') return err({ tag: 'Forbidden' });
  if (deps.mailer === undefined) return err({ tag: 'NotConfigured' });
  const firm = await deps.sales.findProspect(prospectId);
  if (firm === null) return err({ tag: 'NotFound' });
  if (isOptedOut(firm.stage)) return err({ tag: 'OptedOut' });
  const words = checkWords(input);
  if (words !== undefined) return err(words);

  if (sending.has(prospectId)) return err({ tag: 'NotAllowed', reason: 'busy' });
  sending.add(prospectId);
  try {
    const now = deps.clock.now();
    const all = await deps.sales.listEntries();
    const mine = all.filter((e) => e.prospectId === prospectId);
    const refused = checkMayEmail(firm, mine, input.kind, now);
    if (refused !== undefined) return err(refused);
    const sentToday = all.filter(
      (e) => isSentEmail(e) && now.getTime() - e.at.getTime() < DAY_MS,
    ).length;
    if (sentToday >= deps.dailyCap) return err({ tag: 'DailyCapReached' });

    // The words are sent as typed; the look (headline, signature, company footer) is added here, the same way the portal previews it.
    const rendered = renderSalesEmail({ kind: input.kind, body: input.body, look: input.look });
    try {
      await deps.mailer.send({
        to: firm.email as string, // checked in checkMayEmail
        subject: input.subject.trim(),
        text: rendered.text,
        html: rendered.html,
      });
    } catch {
      return err({ tag: 'SendFailed' });
    }

    // The email has gone. A failure to log it must not look like a failure to send, or the person would send it again.
    const followUpIn = input.kind === 'cold' || input.kind === 'listening' ? 7 : undefined;
    const logged = await addEntry(deps, caller, prospectId, {
      how: 'email',
      result: 'sent',
      pitch: input.pitch,
      note: noteFor(input.kind, input.subject.trim()),
      ...(followUpIn === undefined
        ? {}
        : { nextStep: 'Follow up if no reply', nextStepOn: addDays(now, followUpIn) }),
    }).catch(() => undefined);
    return ok({
      prospect: logged?.ok === true ? logged.value.prospect : firm,
      entry: logged?.ok === true ? logged.value.entry : undefined,
      sentToday: sentToday + 1,
      dailyCap: deps.dailyCap,
    });
  } finally {
    sending.delete(prospectId);
  }
}
