import type { EntryDto, ProspectDto } from '@wagonwise/contracts/sales';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import * as salesApi from '../api/sales';
import {
  DRAFT_KINDS,
  DRAFT_LABELS,
  draftEmail,
  emailBlockedReason,
  FOUND_LABELS,
  FOUND_OPTIONS,
  hasPlaceholder,
  lookFor,
  mailtoLink,
  PROBLEM_LABELS,
  PROBLEMS,
  problemFor,
  renderDraft,
  sendRefusalMessage,
  type DraftKind,
  type Found,
  type Problem,
} from '../lib/sales-email';
import { staffErrorMessage } from '../pages/staff/messages';
import { useStaffAuthStore } from '../state/staff-auth-store';
import { useConfirm, useNotify } from './feedback-context';

const STORAGE_KEY = 'wagonwise-sales-email';

interface Remembered {
  readonly phone: string;
  readonly storesLive: boolean;
}

/** The owner's own number and whether the stores are live are the same for every firm, so they are remembered on this browser. */
function recall(): Remembered {
  try {
    const saved = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? 'null',
    ) as Partial<Remembered> | null;
    return { phone: saved?.phone ?? '', storesLive: saved?.storesLive === true };
  } catch {
    return { phone: '', storesLive: false };
  }
}

function remember(value: Remembered): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Remembering is a convenience only.
  }
}

/** The pitch of the most recent contact that had one, which is the natural problem to lead with next. */
const lastPitch = (entries: readonly EntryDto[]): EntryDto['pitch'] =>
  [...entries].sort((a, b) => b.at.localeCompare(a.at)).find((e) => e.pitch !== undefined)?.pitch;

/** Words changed by hand, kept only while the draft they were changed from is the one on screen. */
interface Edited {
  readonly from: string;
  readonly subject: string;
  readonly body: string;
}

/**
 * Writes the emails for a firm from what the notebook already holds (who to ask for, the firm's name, the problem last led with).
 * The words can be changed here. **Send** (when the Zoho mailbox is set up) sends them to the firm's saved company mailbox after a
 * confirmation that names the address, and logs the contact; core refuses a firm the sales rules do not allow (sole traders, firms
 * that opted out, a second first email, a follow-up too soon, past the daily limit). Without it, copy the text or open it in your
 * own mail app and log the contact by hand.
 */
export function SalesEmailDrafts({
  firm,
  entries,
}: {
  firm: ProspectDto;
  entries: readonly EntryDto[];
}) {
  const notify = useNotify();
  const ask = useConfirm();
  const withAccessToken = useStaffAuthStore((s) => s.withAccessToken);
  const queryClient = useQueryClient();
  const blocked = emailBlockedReason(firm);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<DraftKind>(entries.length === 0 ? 'cold' : 'week');
  const [problem, setProblem] = useState<Problem>(problemFor(lastPitch(entries)));
  const [found, setFound] = useState<Found>('on your website');
  const [remembered, setRemembered] = useState<Remembered>(recall);
  const [edited, setEdited] = useState<Edited | null>(null);

  const status = useQuery({
    queryKey: ['sales', 'email-status'],
    queryFn: () => withAccessToken((token) => salesApi.getEmailStatus(token)),
    enabled: open && blocked === undefined,
    staleTime: 60_000,
  });

  const draft = useMemo(
    () => draftEmail(firm, { kind, problem, found, ...remembered }),
    [firm, kind, problem, found, remembered],
  );
  const draftId = `${draft.subject}\n${draft.body}`;
  // A change to a choice above writes a fresh draft, so edits made to the old one are dropped with it.
  const current = edited !== null && edited.from === draftId ? edited : { ...draft, from: draftId };
  const settings = useMemo(
    () => ({ kind, problem, found, ...remembered }),
    [kind, problem, found, remembered],
  );
  // The words are what is edited; the headline, signature and company footer are added around them, here and when it is sent.
  const rendered = useMemo(
    () => renderDraft({ subject: current.subject, body: current.body }, settings),
    [current.subject, current.body, settings],
  );
  const text = `Subject: ${current.subject}\n\n${rendered.text}`;

  const send = useMutation({
    mutationFn: () =>
      withAccessToken((token) =>
        salesApi.sendEmail(token, firm.id, {
          kind,
          subject: current.subject,
          body: current.body,
          look: lookFor(settings),
          // The problem led with is only a pitch for the cold and listening emails, which are the ones that raise one.
          ...(kind === 'cold' || kind === 'listening' ? { pitch: pitchFor(problem) } : {}),
        }),
      ),
    onSuccess: (sent) => {
      void queryClient.invalidateQueries({ queryKey: ['sales'] });
      notify(
        sent.entry === undefined
          ? 'Sent, but it could not be logged. Log the contact below.'
          : `Sent to ${firm.email ?? firm.name} and logged (${sent.sentToday} of ${sent.dailyCap} today)`,
      );
      setOpen(false);
      setEdited(null);
    },
    onError: (error) => {
      notify(
        error instanceof salesApi.SendEmailRefused
          ? sendRefusalMessage(error.tag, error.detail)
          : staffErrorMessage(error),
      );
    },
  });

  const change = (next: Remembered) => {
    setRemembered(next);
    remember(next);
  };

  const confirmSend = () => {
    void ask({
      message: `Send this email now to ${firm.email ?? ''}? It leaves from ${status.data?.from ?? 'the sales mailbox'} and cannot be recalled. It will be logged against ${firm.name}.`,
      confirmLabel: 'Send email',
      tone: 'caution',
    }).then((ok) => {
      if (ok) send.mutate();
    });
  };

  if (blocked !== undefined) {
    return <p className="text-muted text-13">{blocked}</p>;
  }

  if (!open) {
    return (
      <div className="mb-12">
        <button type="button" onClick={() => setOpen(true)}>
          Draft an email
        </button>
      </div>
    );
  }

  const placeholder = hasPlaceholder(current.subject) || hasPlaceholder(current.body);
  const canSend = status.data?.enabled === true && firm.email !== undefined;

  return (
    <section className="card mb-12" aria-label={`Draft an email to ${firm.name}`}>
      <h3 className="mt-0">Draft an email</h3>
      <p className="text-muted text-13">
        Written from what is saved about {firm.name}. Read it and change anything you like.{' '}
        {canSend
          ? `Send emails it from ${status.data?.from ?? 'the sales mailbox'} to ${firm.email ?? ''}; you are asked first.`
          : 'Copy it, or open it in your own mail app.'}
      </p>
      <div className="flex gap-12 wrap items-end mb-12">
        <label>
          <span className="block">Which email</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as DraftKind)}>
            {DRAFT_KINDS.map((k) => (
              <option key={k} value={k}>
                {DRAFT_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="block">The one problem to raise</span>
          <select value={problem} onChange={(e) => setProblem(e.target.value as Problem)}>
            {PROBLEMS.map((p) => (
              <option key={p} value={p}>
                {PROBLEM_LABELS[p]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="block">How you found them</span>
          <select value={found} onChange={(e) => setFound(e.target.value as Found)}>
            {FOUND_OPTIONS.map((f) => (
              <option key={f} value={f}>
                {FOUND_LABELS[f]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="block">Your phone number</span>
          <input
            value={remembered.phone}
            maxLength={40}
            onChange={(e) => change({ ...remembered, phone: e.target.value })}
            style={{ width: 150 }}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={remembered.storesLive}
            onChange={(e) => change({ ...remembered, storesLive: e.target.checked })}
          />{' '}
          Both app stores are live
        </label>
      </div>
      {firm.email === undefined && (
        <p className="text-13">
          No company mailbox saved for this firm yet. Add it with Edit details so the email can be
          sent or opened ready to send.
        </p>
      )}
      <label className="block mb-12">
        <span className="block">Subject</span>
        <input
          value={current.subject}
          maxLength={200}
          onChange={(e) => setEdited({ ...current, subject: e.target.value })}
          style={{ width: '100%' }}
        />
      </label>
      <label className="block mb-12">
        <span className="block">Your words (the headline, signature and footer are added)</span>
        <textarea
          value={current.body}
          rows={16}
          maxLength={5000}
          onChange={(e) => setEdited({ ...current, body: e.target.value })}
          style={{ width: '100%' }}
          data-testid="email-draft"
        />
      </label>
      <div className="mb-12">
        <span className="block">How it will look</span>
        <iframe
          title="How the email will look"
          sandbox=""
          srcDoc={rendered.html}
          style={{
            width: '100%',
            height: 620,
            border: '1px solid #d9e1ee',
            borderRadius: 8,
            background: '#fff',
          }}
          data-testid="email-preview"
        />
      </div>
      {placeholder && (
        <p className="text-13">There is a [bracket] left to fill in. Replace it before sending.</p>
      )}
      <div className="flex gap-8 wrap items-center">
        {canSend && (
          <button
            type="button"
            className="btn-primary"
            disabled={send.isPending || placeholder}
            onClick={confirmSend}
          >
            {send.isPending ? 'Sending…' : 'Send'}
          </button>
        )}
        <button
          type="button"
          className={canSend ? undefined : 'btn-primary'}
          onClick={() =>
            void navigator.clipboard
              .writeText(text)
              .then(() => notify('Copied'))
              .catch(() => notify('Could not copy. Select the text and copy it.'))
          }
        >
          Copy
        </button>
        {firm.email !== undefined && (
          <a href={mailtoLink(firm.email, { subject: current.subject, body: rendered.text })}>
            Open in my email
          </a>
        )}
        <button type="button" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
      <p className="text-muted text-13">
        {canSend
          ? `Sending logs the contact and sets a follow-up in a week. A copy comes to ${status.data?.from ?? 'the sales mailbox'}. At most ${status.data?.dailyCap ?? 20} a day.`
          : 'Copy and Open in my email use the plain-text version, without the styling. Square brackets are for you to fill in. After you send it yourself, log the contact below.'}
      </p>
    </section>
  );
}

/** The log's pitch names for the problems the emails lead with. */
function pitchFor(problem: Problem): 'checks' | 'maintenance' | 'jobs' | 'other' {
  switch (problem) {
    case 'checks':
      return 'checks';
    case 'dates':
      return 'maintenance';
    case 'chasing':
      return 'jobs';
    case 'profit':
      return 'other';
  }
}
