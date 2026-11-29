import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { useState } from 'react';
import {
  type TachographActivityDay,
  type TachographActivityState,
  type TachographDaySegment,
  type TachographRuleSet,
} from '@wagonwise/contracts/tachograph';
import * as tachographApi from '../../api/tachograph';
import { Badge } from '../../components/Badge';
import { ErrorNotice } from '../../components/ErrorNotice';
import { useNotify } from '../../components/feedback-context';
import { Loading } from '../../components/Loading';
import { dayText } from '../../lib/tachograph';
import {
  canStep,
  cardNumbersIn,
  checkedNote,
  dayTotals,
  daysNewestFirst,
  durationText,
  findingText,
  hasExcess,
  RULE_SETS,
  segmentText,
  stepWindow,
  STATE_NAMES,
  STATE_ORDER,
  weekText,
  WEEKLY_LIMIT_MINUTES,
  findingsHeading,
  workingDaysText,
  windowEndingOn,
} from '../../lib/tachograph-activity';
import { useStaffAuthStore } from '../../state/staff-auth-store';

const MINUTES_IN_A_DAY = 1440;

function weekday(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    timeZone: 'UTC',
  });
}

function shortDay(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

/** The key to the colours. Always shown, and every day also says its totals in words, so colour is never all there is. */
function Legend() {
  return (
    <ul className="act-legend" aria-label="Key">
      {STATE_ORDER.map((state) => (
        <li key={state}>
          <span className={`act-swatch act-seg-${state}`} aria-hidden="true" />
          {STATE_NAMES[state]}
        </li>
      ))}
      <li>
        <span className="act-swatch act-seg-manual act-seg-rest" aria-hidden="true" />
        Entered by hand, card out
      </li>
      <li>
        <span className="act-swatch act-seg-over" aria-hidden="true" />
        Driving past a limit (possible)
      </li>
    </ul>
  );
}

function Bar({ segments }: { segments: readonly TachographDaySegment[] }) {
  return (
    <div className="act-track">
      {segments.map((s) => (
        <span
          key={`${s.from}-${s.state}`}
          className={`act-seg act-seg-${s.state}${s.manual ? ' act-seg-manual' : ''}${(s.exceeds ?? []).length > 0 ? ' act-seg-over' : ''}`}
          style={{
            left: `${(s.from / MINUTES_IN_A_DAY) * 100}%`,
            width: `${((s.to - s.from) / MINUTES_IN_A_DAY) * 100}%`,
          }}
          title={segmentText(s)}
        />
      ))}
    </div>
  );
}

function DayRow({ date, day }: { date: string; day: TachographActivityDay | undefined }) {
  const label = (
    <div className="act-date">
      {shortDay(date)}
      <small>{weekday(date)}</small>
    </div>
  );
  if (day === undefined) {
    return (
      <div className="act-day" data-testid={`day-${date}`}>
        {label}
        <div className="text-muted">No record in the files we hold.</div>
      </div>
    );
  }
  if (day.segments === null) {
    return (
      <div className="act-day" data-testid={`day-${date}`}>
        {label}
        <div className="text-muted">
          This day&apos;s times did not read cleanly, so they are not shown. The file is kept as it
          was sent.
        </div>
      </div>
    );
  }
  const totals = dayTotals(day.segments);
  const parts = STATE_ORDER.filter((s) => totals[s] > 0);
  const summary = parts.map((s) => `${STATE_NAMES[s]} ${durationText(totals[s])}`).join(', ');
  return (
    <div className="act-day" data-testid={`day-${date}`}>
      {label}
      <div
        role="img"
        aria-label={`${dayText(date)}: ${summary === '' ? 'nothing recorded' : summary}`}
      >
        <Bar segments={day.segments} />
      </div>
      <div className="act-totals">
        {hasExcess(day) && (
          <Badge tone="danger" icon="stop">
            Possible infringement
          </Badge>
        )}
        {parts.length === 0 && <span>Nothing recorded for this day.</span>}
        {parts.map((s: TachographActivityState) => (
          <span key={s}>
            {STATE_NAMES[s]} <b>{durationText(totals[s])}</b>
          </span>
        ))}
        {day.distanceKm > 0 && (
          <span>
            Distance <b>{day.distanceKm} km</b>
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * A driver's days as bars across 24 hours, a fortnight at a time, read from their card files when this is opened: a tall bar is
 * driving, then other work, availability, and a short one a break or rest. The times are UTC, the day a card record is kept for. It
 * shows what the card files say, marks driving past the limits it checks as a possible infringement, and never says a rule was met.
 */
export function ActivityDays({
  companyId,
  driverId,
  covered,
}: {
  companyId: string;
  driverId: string;
  /** The first and last day any file has a record for. */
  covered: { from: string; to: string };
}) {
  const withAccessToken = useStaffAuthStore((s) => s.withAccessToken);
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [end, setEnd] = useState<string | undefined>(undefined);
  const to = end !== undefined && end <= covered.to ? end : covered.to;
  const { from } = windowEndingOn(to);

  const activity = useQuery({
    queryKey: ['tachograph-activity', companyId, driverId, from, to],
    queryFn: () =>
      withAccessToken((token) =>
        tachographApi.getTachographActivity(token, companyId, driverId, from, to),
      ),
    placeholderData: keepPreviousData,
  });

  const changeRules = useMutation({
    mutationFn: (ruleSet: TachographRuleSet) =>
      withAccessToken((token) =>
        tachographApi.setTachographDriverRules(token, companyId, driverId, ruleSet),
      ),
    onSuccess: async () => {
      // The findings and the bars marked past a limit are all worked out against the rules, so every window is read again.
      await queryClient.invalidateQueries({
        queryKey: ['tachograph-activity', companyId, driverId],
      });
      notify('Saved');
    },
  });
  const ruleSet = activity.data?.ruleSet ?? 'assimilated';
  const days = activity.data?.days ?? [];
  const byDate = new Map(days.map((d) => [d.date, d]));
  const cards = cardNumbersIn(days);
  const findings = activity.data?.findings ?? [];
  const weeks = activity.data?.weeks ?? [];

  return (
    <section className="box mb-16" aria-labelledby="history-days">
      <h2 id="history-days">Days</h2>
      <p className="text-muted">
        What the card files say each day was spent on: a tall bar is driving, then other work,
        availability, and a short bar a break or rest. Times are UTC (in UK summer time, local
        clocks are an hour ahead). From the card files, not the legal record.
      </p>
      <Legend />
      <div className="mb-12">
        <label>
          Rules to check against{' '}
          <select
            value={ruleSet}
            disabled={activity.isPending || changeRules.isPending}
            onChange={(e) => changeRules.mutate(e.target.value as TachographRuleSet)}
          >
            {RULE_SETS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <p className="text-muted mt-8 mb-0" data-testid="activity-rules-hint">
          {RULE_SETS.find((r) => r.value === ruleSet)?.hint} The rules a driver is checked against
          depend on the vehicle and the journey, which the card file does not give, so this is your
          choice for this driver. It only changes which checks are run when the days are opened.
        </p>
      </div>
      <div className="flex gap-8 mb-12">
        <button
          type="button"
          disabled={!canStep(to, -1, covered)}
          onClick={() => setEnd(stepWindow(to, -1, covered))}
        >
          Earlier days
        </button>
        <span className="text-muted" aria-live="polite">
          {dayText(from)} to {dayText(to)}
        </span>
        <button
          type="button"
          disabled={!canStep(to, 1, covered)}
          onClick={() => setEnd(stepWindow(to, 1, covered))}
        >
          Later days
        </button>
      </div>
      {activity.isError && <ErrorNotice error={activity.error} />}
      {cards.length > 0 && (
        <p data-testid="activity-cards">
          <strong>These days come from files with more than one card number</strong>{' '}
          <span className="text-muted">
            ({cards.join(', ')}). Check they are all this driver&apos;s.
          </span>
        </p>
      )}
      {!activity.isPending && (
        <div
          className="box mb-12"
          data-testid="activity-findings"
          role="region"
          aria-label="Possible infringements"
        >
          <h3>{findingsHeading(findings.length, activity.data?.workingDays)}</h3>
          {activity.data?.workingDays !== undefined && (
            <p className="text-muted" data-testid="activity-working-days">
              {workingDaysText(activity.data.workingDays)}.
            </p>
          )}
          {findings.length > 0 && (
            <ul>
              {findings.map((f) => (
                <li key={`${f.kind}-${f.date}-${f.minute}`} className="text-danger">
                  {findingText(f)}
                </li>
              ))}
            </ul>
          )}
          {weeks.length > 0 && (
            <p className="mt-8 mb-0">
              <strong>Driving by week</strong>
            </p>
          )}
          {weeks.length > 0 && (
            <ul className="act-weeks" data-testid="activity-weeks">
              {weeks.map((w) => (
                <li
                  key={w.weekStart}
                  className={
                    ruleSet === 'assimilated' && w.drivingMinutes > WEEKLY_LIMIT_MINUTES
                      ? 'text-danger'
                      : ''
                  }
                >
                  {weekText(w)}
                </li>
              ))}
            </ul>
          )}
          <details className="mt-8">
            <summary>What was checked, and what was not</summary>
            <p className="text-muted mt-8" data-testid="activity-checked-note">
              {checkedNote(ruleSet)}
            </p>
          </details>
        </div>
      )}
      {activity.isPending ? (
        <Loading />
      ) : (
        <div>
          <div className="act-day act-head" aria-hidden="true">
            <div />
            <div className="act-axis">
              {['00:00', '06:00', '12:00', '18:00', '24:00'].map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
          </div>
          {daysNewestFirst(from, to).map((date) => (
            <DayRow key={date} date={date} day={byDate.get(date)} />
          ))}
        </div>
      )}
    </section>
  );
}
