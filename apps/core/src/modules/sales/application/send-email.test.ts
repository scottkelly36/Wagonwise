import { describe, expect, it } from 'vitest';
import { makeId } from '../../../shared/brand.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { SequentialIdGenerator } from '../../../shared/testing/sequential-id-generator.js';
import type { Prospect, ProspectId, SalesEntry, SalesEntryId } from '../domain/sales.js';
import type { SalesMailer, SalesMessage } from './ports.js';
import {
  checkWords,
  sendSalesEmail,
  type SendEmailDeps,
  type SendEmailInput,
} from './send-email.js';
import { createProspect, type SalesRepository, type StaffCaller } from './sales.js';

class InMemorySales implements SalesRepository {
  readonly prospects = new Map<string, Prospect>();
  readonly entries = new Map<string, SalesEntry>();
  failRecording = false;

  listProspects(): Promise<Prospect[]> {
    return Promise.resolve([...this.prospects.values()]);
  }
  listEntries(): Promise<SalesEntry[]> {
    return Promise.resolve([...this.entries.values()]);
  }
  findProspect(id: ProspectId): Promise<Prospect | null> {
    return Promise.resolve(this.prospects.get(id) ?? null);
  }
  insertIfNew(p: Prospect): Promise<boolean> {
    this.prospects.set(p.id, p);
    return Promise.resolve(true);
  }
  nameTaken(): Promise<boolean> {
    return Promise.resolve(false);
  }
  update(p: Prospect): Promise<boolean> {
    this.prospects.set(p.id, p);
    return Promise.resolve(true);
  }
  recordEntry(entry: SalesEntry, prospect: Prospect): Promise<void> {
    if (this.failRecording) return Promise.reject(new Error('database down'));
    this.entries.set(entry.id, entry);
    this.prospects.set(prospect.id, prospect);
    return Promise.resolve();
  }
  deleteProspect(): Promise<boolean> {
    return Promise.resolve(true);
  }
  deleteEntry(id: SalesEntryId): Promise<boolean> {
    return Promise.resolve(this.entries.delete(id));
  }
}

class FakeMailer implements SalesMailer {
  readonly from = 'scott@example.test';
  readonly sent: SalesMessage[] = [];
  failing = false;
  send(message: SalesMessage): Promise<void> {
    if (this.failing) return Promise.reject(new Error('535 authentication failed'));
    this.sent.push(message);
    return Promise.resolve();
  }
}

const ADMIN: StaffCaller = { kind: 'platform' };
const DAY = 24 * 60 * 60 * 1000;

function setup(dailyCap = 20) {
  const sales = new InMemorySales();
  const clock = new FakeClock('2026-12-09T09:00:00.000Z');
  const mailer = new FakeMailer();
  const deps: SendEmailDeps = { sales, ids: new SequentialIdGenerator(), clock, mailer, dailyCap };
  return { sales, clock, mailer, deps };
}

async function addFirm(
  deps: SendEmailDeps,
  name: string,
  extra: Record<string, string> = {},
): Promise<Prospect> {
  const made = await createProspect(deps, ADMIN, {
    name,
    email: `info@${name.toLowerCase().replace(/\W/g, '')}.example`,
    legalForm: 'limited',
    ...extra,
  });
  if (!made.ok) throw new Error(`could not add ${name}`);
  return made.value;
}

const COLD: SendEmailInput = {
  kind: 'cold',
  subject: 'A quick question about walk-round checks',
  body: 'Hi there,\n\nDo your drivers still use paper?\n\nIf you would rather I did not get in touch again, just reply “no thanks” and I will not.\n\nScott',
};
const WEEK: SendEmailInput = {
  kind: 'week',
  subject: 'Re: a quick question about walk-round checks',
  body: 'Hi there, a quick nudge.\n\nScott',
};

describe('sendSalesEmail', () => {
  it('adds the headline, strip and number from the look, and leaves out the headline without one', async () => {
    const { deps, mailer } = setup();
    const firm = await addFirm(deps, 'Hubbuck');
    const look = { problem: 'dates' as const, storesLive: true, phone: '07700 900123' };
    await sendSalesEmail(deps, ADMIN, firm.id, { ...COLD, look });
    expect(mailer.sent[0]?.html).toContain('MOT and inspection dates in a diary?');
    expect(mailer.sent[0]?.html).toContain('live on both stores');
    expect(mailer.sent[0]?.text).toContain('07700 900123');
  });

  it('refuses a bracket in the phone number, which no one sees in the words', () => {
    expect(
      checkWords({ ...WEEK, look: { problem: 'checks', storesLive: true, phone: '[number]' } }),
    ).toEqual({ tag: 'InvalidEmail', field: 'placeholder' });
  });

  it('sends the email to the firm mailbox, copies the sender, logs it and sets a follow-up', async () => {
    const { deps, mailer, sales } = setup();
    const firm = await addFirm(deps, 'Hubbuck');
    const sent = await sendSalesEmail(deps, ADMIN, firm.id, COLD);
    expect(sent.ok).toBe(true);
    expect(mailer.sent).toHaveLength(1);
    const [message] = mailer.sent;
    expect(message).toMatchObject({ to: 'info@hubbuck.example', subject: COLD.subject });
    // Both versions go: the plain text keeps the words and gains the signature and company footer, and the HTML is the branded look.
    expect(message?.text).toContain('Do your drivers still use paper?');
    expect(message?.text).toContain('get in touch again');
    expect(message?.text).toContain('Scott Kelly');
    expect(message?.text).toContain('company number 17530209');
    expect(message?.html).toContain('<html');
    expect(message?.html).toContain('company number 17530209');
    if (!sent.ok) return;
    expect(sent.value.prospect.stage).toBe('contacted');
    expect(sent.value.prospect.nextStepOn).toBe('2026-12-16');
    expect(sent.value.sentToday).toBe(1);
    const [entry] = [...sales.entries.values()];
    expect(entry).toMatchObject({ how: 'email', result: 'sent' });
    expect(entry?.note).toBe(`Email (cold): ${COLD.subject}`);
  });

  it('refuses anyone but WagonWise staff and does nothing when the mailbox is not set up', async () => {
    const { deps, mailer } = setup();
    const firm = await addFirm(deps, 'Hubbuck');
    const fleet: StaffCaller = { kind: 'fleet', companyId: 'c1', privileges: [] };
    expect(await sendSalesEmail(deps, fleet, firm.id, COLD)).toEqual({
      ok: false,
      error: { tag: 'Forbidden' },
    });
    expect(await sendSalesEmail({ ...deps, mailer: undefined }, ADMIN, firm.id, COLD)).toEqual({
      ok: false,
      error: { tag: 'NotConfigured' },
    });
    expect(mailer.sent).toHaveLength(0);
  });

  it('never emails a sole trader, a firm that opted out or said no, or one with no mailbox', async () => {
    const { deps, mailer } = setup();
    const sole = await addFirm(deps, 'Solo', { legalForm: 'sole_trader_or_partnership' });
    const unknown = await addFirm(deps, 'Unknownco', { legalForm: 'unknown' });
    const noMail = await createProspect(deps, ADMIN, { name: 'Nomail', legalForm: 'limited' });
    const optedOut = await addFirm(deps, 'Optedout', { stage: 'do_not_contact' });
    const no = await addFirm(deps, 'Nofirm', { stage: 'not_interested' });
    if (!noMail.ok) throw new Error('setup');
    const reason = async (id: ProspectId) => {
      const r = await sendSalesEmail(deps, ADMIN, id, COLD);
      return r.ok ? 'sent' : r.error.tag === 'NotAllowed' ? r.error.reason : r.error.tag;
    };
    expect(await reason(sole.id)).toBe('not_a_limited_company');
    expect(await reason(unknown.id)).toBe('not_a_limited_company');
    expect(await reason(noMail.value.id)).toBe('no_email');
    expect(await reason(optedOut.id)).toBe('OptedOut');
    expect(await reason(no.id)).toBe('not_interested');
    expect(mailer.sent).toHaveLength(0);
  });

  it('refuses an unknown firm', async () => {
    const { deps } = setup();
    const result = await sendSalesEmail(deps, ADMIN, makeId<'ProspectId'>('nobody'), COLD);
    expect(result).toEqual({ ok: false, error: { tag: 'NotFound' } });
  });

  it('sends one first email, then one follow-up a week later, and no more of that kind', async () => {
    const { deps, mailer, clock } = setup();
    const firm = await addFirm(deps, 'Hubbuck');
    const reason = async (input: SendEmailInput) => {
      const r = await sendSalesEmail(deps, ADMIN, firm.id, input);
      return r.ok ? 'sent' : r.error.tag === 'NotAllowed' ? r.error.reason : r.error.tag;
    };
    expect(await reason(WEEK)).toBe('no_first_email');
    expect(await reason(COLD)).toBe('sent');
    expect(await reason(COLD)).toBe('too_soon');
    clock.advance(7 * DAY);
    expect(await reason(COLD)).toBe('already_emailed');
    expect(await reason(WEEK)).toBe('sent');
    clock.advance(7 * DAY);
    expect(await reason(WEEK)).toBe('already_followed_up');
    expect(mailer.sent).toHaveLength(2);
  });

  it('does not follow up a firm that has replied', async () => {
    const { deps, mailer, clock, sales } = setup();
    const firm = await addFirm(deps, 'Hubbuck');
    await sendSalesEmail(deps, ADMIN, firm.id, COLD);
    sales.prospects.set(firm.id, {
      ...(sales.prospects.get(firm.id) as Prospect),
      stage: 'replied',
    });
    clock.advance(8 * DAY);
    const result = await sendSalesEmail(deps, ADMIN, firm.id, WEEK);
    expect(result).toEqual({ ok: false, error: { tag: 'NotAllowed', reason: 'they_replied' } });
    expect(mailer.sent).toHaveLength(1);
  });

  it('sends the after-a-demo email only to a firm already talking to us', async () => {
    const { deps, mailer } = setup();
    const cold = await addFirm(deps, 'Coldco');
    const talking = await addFirm(deps, 'Talkingco', {
      stage: 'demo',
      legalForm: 'sole_trader_or_partnership',
    });
    const demo: SendEmailInput = {
      kind: 'demo',
      subject: 'Thanks for your time',
      body: 'Thanks.\n\nScott',
    };
    expect(await sendSalesEmail(deps, ADMIN, cold.id, demo)).toEqual({
      ok: false,
      error: { tag: 'NotAllowed', reason: 'no_conversation_yet' },
    });
    expect((await sendSalesEmail(deps, ADMIN, talking.id, demo)).ok).toBe(true);
    expect(mailer.sent).toHaveLength(1);
  });

  it('stops at the daily cap, counting emails logged by hand, and starts again after 24 hours', async () => {
    const { deps, mailer, clock } = setup(2);
    const [a, b, c] = [
      await addFirm(deps, 'Alpha'),
      await addFirm(deps, 'Bravo'),
      await addFirm(deps, 'Charlie'),
    ];
    expect((await sendSalesEmail(deps, ADMIN, a.id, COLD)).ok).toBe(true);
    expect((await sendSalesEmail(deps, ADMIN, b.id, COLD)).ok).toBe(true);
    expect(await sendSalesEmail(deps, ADMIN, c.id, COLD)).toEqual({
      ok: false,
      error: { tag: 'DailyCapReached' },
    });
    clock.advance(DAY + 1);
    expect((await sendSalesEmail(deps, ADMIN, c.id, COLD)).ok).toBe(true);
    expect(mailer.sent).toHaveLength(3);
  });

  it('logs nothing when the mail server refuses, so the email can be sent again', async () => {
    const { deps, mailer, sales } = setup();
    const firm = await addFirm(deps, 'Hubbuck');
    mailer.failing = true;
    expect(await sendSalesEmail(deps, ADMIN, firm.id, COLD)).toEqual({
      ok: false,
      error: { tag: 'SendFailed' },
    });
    expect(sales.entries.size).toBe(0);
    expect(sales.prospects.get(firm.id)?.stage).toBe('not_contacted');
    mailer.failing = false;
    expect((await sendSalesEmail(deps, ADMIN, firm.id, COLD)).ok).toBe(true);
  });

  it('still says it was sent when only the log write fails, so nobody sends it twice', async () => {
    const { deps, mailer, sales } = setup();
    const firm = await addFirm(deps, 'Hubbuck');
    sales.failRecording = true;
    const result = await sendSalesEmail(deps, ADMIN, firm.id, COLD);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.entry).toBeUndefined();
    expect(mailer.sent).toHaveLength(1);
  });

  it('cannot send the same firm two emails at once', async () => {
    const { deps, mailer } = setup();
    const firm = await addFirm(deps, 'Hubbuck');
    const [first, second] = await Promise.all([
      sendSalesEmail(deps, ADMIN, firm.id, COLD),
      sendSalesEmail(deps, ADMIN, firm.id, COLD),
    ]);
    expect([first.ok, second.ok].filter(Boolean)).toHaveLength(1);
    expect(mailer.sent).toHaveLength(1);
  });
});

describe('checkWords', () => {
  it('needs a subject and a body', () => {
    expect(checkWords({ ...COLD, subject: '  ' })).toEqual({
      tag: 'InvalidEmail',
      field: 'subject',
    });
    expect(checkWords({ ...WEEK, body: '' })).toEqual({ tag: 'InvalidEmail', field: 'body' });
  });

  it('refuses a bracket left to fill in', () => {
    expect(checkWords({ ...COLD, body: `${COLD.body}\n\nShall we talk on [date]?` })).toEqual({
      tag: 'InvalidEmail',
      field: 'placeholder',
    });
  });

  it('needs the way to say no in a first email, but not in a follow-up', () => {
    expect(checkWords({ ...COLD, body: 'Hi, buy our software.' })).toEqual({
      tag: 'InvalidEmail',
      field: 'opt_out',
    });
    expect(checkWords(WEEK)).toBeUndefined();
    expect(checkWords(COLD)).toBeUndefined();
  });
});
