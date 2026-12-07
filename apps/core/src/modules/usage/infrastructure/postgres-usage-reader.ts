import { sql, type Kysely } from 'kysely';
import {
  type SiteSummary,
  FLOW_CHOICE_EVENTS,
  FLOW_FUNNEL_STEPS,
  type Activity,
  type FlowsSummary,
  type UsageFirm,
  type UsageActivity,
  type UsageDrivers,
  type UsageFirms,
  type UsageOverview,
  type UsageReader,
} from '../application/usage.js';

const FLOW_WINDOW_DAYS = 7;

export type UntypedDb = Kysely<Record<string, unknown>>;

/** The UK calendar day of `at`, as `YYYY-MM-DD`. */
const ukDay = (at: Date): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(at);

interface ActivityRow {
  readonly total: number;
  readonly never: number;
  readonly a24: number;
  readonly a7: number;
  readonly a30: number;
}

const toActivity = (r: ActivityRow | undefined): Activity => ({
  total: r?.total ?? 0,
  neverSignedIn: r?.never ?? 0,
  active24h: r?.a24 ?? 0,
  active7d: r?.a7 ?? 0,
  active30d: r?.a30 ?? 0,
});

type WeekRow = { week: string; count: number };

/**
 * The read-model adapter for the usage report (AGENTS.md rule 7): raw SQL across the schemas it summarises, counts only.
 * Runs in the platform scope, where Row-Level Security lets every table be read.
 */
export class PostgresUsageReader implements UsageReader {
  constructor(private readonly db: UntypedDb) {}

  /** The headline figures: who uses the app, how far drivers get, and how many firms. The cheap view the page opens on. */
  async overview(now: Date): Promise<UsageOverview> {
    const db = this.db;
    const today = ukDay(now);

    const drivers = await sql<ActivityRow>`
      select count(*)::int as total,
             count(*) filter (where s.last is null)::int as never,
             count(*) filter (where s.last >= ${now}::timestamptz - interval '24 hours')::int as a24,
             count(*) filter (where s.last >= ${now}::timestamptz - interval '7 days')::int as a7,
             count(*) filter (where s.last >= ${now}::timestamptz - interval '30 days')::int as a30
      from identity.drivers d
      left join (select driver_id, max(last_used_at) as last from identity.sessions group by driver_id) s
        on s.driver_id = d.id
      where d.deleted_at is null`.execute(db);

    // Deleting an account keeps its row (anonymised, with deleted_at set), so every driver figure below leaves those rows out and
    // this one counts them.
    const deleted = await sql<{ deleted: number }>`
      select count(*)::int as deleted from identity.drivers where deleted_at is not null`.execute(
      db,
    );

    const staff = await sql<ActivityRow>`
      select count(*)::int as total,
             count(*) filter (where s.last is null)::int as never,
             count(*) filter (where s.last >= ${now}::timestamptz - interval '24 hours')::int as a24,
             count(*) filter (where s.last >= ${now}::timestamptz - interval '7 days')::int as a7,
             count(*) filter (where s.last >= ${now}::timestamptz - interval '30 days')::int as a30
      from companies.staff_accounts a
      left join (select staff_id, max(last_used_at) as last from companies.staff_sessions group by staff_id) s
        on s.staff_id = a.id
      where a.removed_at is null`.execute(db);

    const counts = await sql<{ devices: number; running: number; testers: number }>`
      select (select count(*) from identity.devices)::int as devices,
             (select count(*) from routing.active_trips where ended_at is null)::int as running,
             (select count(*) from signups.testers)::int as testers`.execute(db);

    // How far drivers have got: different drivers at each stage, joined to the accounts that still exist. Trips older than the
    // route retention period are deleted by housekeeping, so the trip figures cover that period.
    const funnel = await sql<{
      accounts: number;
      signed_in: number;
      has_vehicle: number;
      planned: number;
      trip: number;
      trip_two_days: number;
    }>`
      with trip_days as (
        select t.driver_id, count(distinct (t.started_at at time zone 'Europe/London')::date) as days
        from routing.active_trips t
        join identity.drivers d on d.id = t.driver_id and d.deleted_at is null
        group by t.driver_id
      )
      select
        (select count(*) from identity.drivers where deleted_at is null)::int as accounts,
        (select count(*) from identity.drivers d
           where d.deleted_at is null
             and exists (select 1 from identity.sessions s where s.driver_id = d.id and s.last_used_at is not null))::int as signed_in,
        (select count(*) from identity.drivers d
           where d.deleted_at is null
             and exists (select 1 from routing.vehicle_profiles v where v.driver_id = d.id))::int as has_vehicle,
        (select count(*) from identity.drivers d
           where d.deleted_at is null
             and exists (select 1 from routing.route_plans p where p.driver_id = d.id))::int as planned,
        (select count(*) from trip_days)::int as trip,
        (select count(*) from trip_days where days >= 2)::int as trip_two_days`.execute(db);

    const tripsToday = await sql<{ count: number }>`
      select count(*)::int as count from routing.active_trips
      where (started_at at time zone 'Europe/London')::date = ${today}::date`.execute(db);

    // Only how many firms there are and how many were used in the last week; the list with the detail is its own view.
    const firmCounts = await sql<{ total: number; active: number }>`
      select count(*)::int as total,
             count(*) filter (where last_active >= ${now}::timestamptz - interval '7 days')::int as active
      from (
        select greatest(
          (select max(ss.last_used_at) from companies.staff_sessions ss
             join companies.staff_accounts s on s.id = ss.staff_id where s.company_id = c.id),
          (select max(ds.last_used_at) from identity.sessions ds
             join fleet.driver_links l on l.driver_id = ds.driver_id and l.company_id = c.id and l.status = 'active')
        ) as last_active
        from companies.companies c
      ) f`.execute(db);

    const c = counts.rows[0];
    const f = funnel.rows[0];
    return {
      generatedAt: now,
      drivers: toActivity(drivers.rows[0]),
      deletedDrivers: deleted.rows[0]?.deleted ?? 0,
      staff: toActivity(staff.rows[0]),
      devices: c?.devices ?? 0,
      testers: c?.testers ?? 0,
      tripsRunningNow: c?.running ?? 0,
      tripsToday: tripsToday.rows[0]?.count ?? 0,
      firms: {
        total: firmCounts.rows[0]?.total ?? 0,
        activeThisWeek: firmCounts.rows[0]?.active ?? 0,
      },
      funnel: {
        accounts: f?.accounts ?? 0,
        signedIn: f?.signed_in ?? 0,
        hasVehicle: f?.has_vehicle ?? 0,
        plannedRoute: f?.planned ?? 0,
        startedTrip: f?.trip ?? 0,
        startedTripOnTwoDays: f?.trip_two_days ?? 0,
      },
    };
  }

  /** New drivers by day and how many come back week by week. */
  async drivers(now: Date): Promise<UsageDrivers> {
    const db = this.db;
    const today = ukDay(now);

    // The drivers who joined on each of the last 14 UK days, and how far each day's drivers have got so far.
    const cohorts = await sql<{
      day: string;
      joined: number;
      has_vehicle: number;
      planned: number;
      trip: number;
    }>`
      select to_char(d.day, 'YYYY-MM-DD') as day,
             count(dr.id)::int as joined,
             (count(dr.id) filter (where exists (
                select 1 from routing.vehicle_profiles v where v.driver_id = dr.id)))::int as has_vehicle,
             (count(dr.id) filter (where exists (
                select 1 from routing.route_plans p where p.driver_id = dr.id)))::int as planned,
             (count(dr.id) filter (where exists (
                select 1 from routing.active_trips t where t.driver_id = dr.id)))::int as trip
      from generate_series(${today}::date - 13, ${today}::date, interval '1 day') as d(day)
      left join identity.drivers dr
        on (dr.created_at at time zone 'Europe/London')::date = d.day::date and dr.deleted_at is null
      group by d.day order by d.day`.execute(db);

    // The drivers who joined in each of the last 8 UK weeks, and for each week from then to this one, how many of them started a
    // trip in it. From routing.driver_trip_weeks, which outlives the trips themselves.
    const retention = await sql<{ week: string; joined: number; active: number[] }>`
      with this_week as (select date_trunc('week', ${today}::date)::date as week),
      cohort as (
        select d.id, date_trunc('week', d.created_at at time zone 'Europe/London')::date as week
        from identity.drivers d
        where d.deleted_at is null
      )
      select to_char(w.week, 'YYYY-MM-DD') as week,
             (select count(*) from cohort c where c.week = w.week)::int as joined,
             (select coalesce(array_agg(n order by k), '{}')
                from (select k, (select count(*) from routing.driver_trip_weeks t
                                   join cohort c on c.id = t.driver_id
                                   where c.week = w.week::date and t.week = w.week::date + 7 * k)::int as n
                      from generate_series(0, ((select week from this_week) - w.week::date) / 7) as k) as per_week
             ) as active
      from generate_series((select week from this_week) - 49, (select week from this_week), interval '7 days') as w(week)
      order by w.week`.execute(db);

    return {
      generatedAt: now,
      newDriversByDay: cohorts.rows.map((row) => ({
        day: row.day,
        joined: row.joined,
        hasVehicle: row.has_vehicle,
        plannedRoute: row.planned,
        startedTrip: row.trip,
      })),
      retentionByWeek: retention.rows.map((row) => ({
        weekStart: row.week,
        joined: row.joined,
        startedTripInWeek: row.active,
      })),
    };
  }

  /** Trips, jobs and checks over the last weeks. */
  async activity(now: Date): Promise<UsageActivity> {
    const db = this.db;
    const today = ukDay(now);

    const tripsPerDay = await sql<{ day: string; count: number }>`
      select to_char(d.day, 'YYYY-MM-DD') as day, count(t.id)::int as count
      from generate_series(${today}::date - 13, ${today}::date, interval '1 day') as d(day)
      left join routing.active_trips t
        on (t.started_at at time zone 'Europe/London')::date = d.day::date
      group by d.day order by d.day`.execute(db);

    const created = await sql<WeekRow>`
      select to_char(w.week, 'YYYY-MM-DD') as week, count(j.id)::int as count
      from generate_series(date_trunc('week', ${today}::date)::date - 49, date_trunc('week', ${today}::date)::date, interval '7 days') as w(week)
      left join jobs.jobs j
        on date_trunc('week', j.created_at at time zone 'Europe/London')::date = w.week::date
      group by w.week order by w.week`.execute(db);

    const delivered = await sql<WeekRow>`
      with done as (
        select (e.entry->>'at')::timestamptz as at
        from jobs.jobs j, jsonb_array_elements(j.timeline) as e(entry)
        where j.status = 'delivered' and e.entry->>'status' = 'delivered'
      )
      select to_char(w.week, 'YYYY-MM-DD') as week, count(done.at)::int as count
      from generate_series(date_trunc('week', ${today}::date)::date - 49, date_trunc('week', ${today}::date)::date, interval '7 days') as w(week)
      left join done
        on date_trunc('week', done.at at time zone 'Europe/London')::date = w.week::date
      group by w.week order by w.week`.execute(db);

    const checks = await sql<WeekRow>`
      select to_char(w.week, 'YYYY-MM-DD') as week, count(c.id)::int as count
      from generate_series(date_trunc('week', ${today}::date)::date - 49, date_trunc('week', ${today}::date)::date, interval '7 days') as w(week)
      left join checks.checks c
        on date_trunc('week', c.check_day::timestamp)::date = w.week::date
      group by w.week order by w.week`.execute(db);

    const week = (rows: WeekRow[]) => rows.map((r) => ({ weekStart: r.week, count: r.count }));
    return {
      generatedAt: now,
      tripsPerDay: tripsPerDay.rows,
      jobsCreatedPerWeek: week(created.rows),
      jobsDeliveredPerWeek: week(delivered.rows),
      checksPerWeek: week(checks.rows),
    };
  }

  /** Every firm with how much it has set up and when it was last used. */
  async firms(now: Date): Promise<UsageFirms> {
    const db = this.db;

    const firms = await sql<{
      id: string;
      name: string;
      drivers: number;
      vehicles: number;
      staff: number;
      jobs: number;
      last_active: Date | null;
    }>`
      select c.id, c.name,
        (select count(*) from fleet.driver_links l where l.company_id = c.id and l.status = 'active')::int as drivers,
        (select count(*) from fleet.vehicles v where v.company_id = c.id)::int as vehicles,
        (select count(*) from companies.staff_accounts s where s.company_id = c.id and s.removed_at is null)::int as staff,
        (select count(*) from jobs.jobs j where j.company_id = c.id
           and j.created_at >= date_trunc('month', ${now}::timestamptz at time zone 'Europe/London') at time zone 'Europe/London')::int as jobs,
        greatest(
          (select max(ss.last_used_at) from companies.staff_sessions ss
             join companies.staff_accounts s on s.id = ss.staff_id where s.company_id = c.id),
          (select max(ds.last_used_at) from identity.sessions ds
             join fleet.driver_links l on l.driver_id = ds.driver_id and l.company_id = c.id and l.status = 'active')
        ) as last_active
      from companies.companies c
      order by last_active desc nulls last, c.name`.execute(db);

    return {
      generatedAt: now,
      firms: firms.rows.map((r): UsageFirm => ({
        id: r.id,
        name: r.name,
        drivers: r.drivers,
        vehicles: r.vehicles,
        staff: r.staff,
        jobsThisMonth: r.jobs,
        lastActiveAt: r.last_active,
      })),
    };
  }

  /** The anonymous flow events of the last 7 days, counted by session. No driver is in the table, so none can be named here. */
  async flows(now: Date): Promise<FlowsSummary> {
    const db = this.db;
    const since = sql`${now}::timestamptz - make_interval(days => ${FLOW_WINDOW_DAYS})`;

    const totals = await sql<{
      sessions: number;
      events: number;
      reminders: number;
      referral_opened: number;
      referral_shared: number;
    }>`
      select count(distinct session_id)::int as sessions, count(*)::int as events,
             count(*) filter (where event = 'reminder_opened')::int as reminders,
             count(*) filter (where event = 'referral_opened')::int as referral_opened,
             count(*) filter (where event = 'referral_shared')::int as referral_shared
      from usage.flow_events where at >= ${since}`.execute(db);

    const steps = await sql<{ event: string; sessions: number }>`
      select event, count(distinct session_id)::int as sessions
      from usage.flow_events
      where at >= ${since} and event = any(${[...FLOW_FUNNEL_STEPS]}::text[])
      group by event`.execute(db);
    const stepCount = new Map(steps.rows.map((r) => [r.event, r.sessions]));

    const byVersion = await sql<{
      version: string;
      update_date: string | null;
      sessions: number;
      opened: number;
      started: number;
    }>`
      select app_version as version, to_char(update_date, 'YYYY-MM-DD') as update_date,
             count(distinct session_id)::int as sessions,
             count(distinct session_id) filter (where event = 'plan_opened')::int as opened,
             count(distinct session_id) filter (where event = 'trip_started')::int as started
      from usage.flow_events where at >= ${since}
      group by app_version, update_date
      order by string_to_array(app_version, '.')::int[] desc, update_date desc nulls last
      limit 5`.execute(db);

    // Each session's first time at each step; the medians use only sessions that reached both, in that order.
    const medians = await sql<{ plan_to_press: number | null; route_to_start: number | null }>`
      with firsts as (
        select session_id,
               min(at) filter (where event = 'plan_opened') as opened,
               min(at) filter (where event = 'destination_chosen') as pressed,
               min(at) filter (where event = 'route_shown') as shown,
               min(at) filter (where event = 'trip_started') as started
        from usage.flow_events where at >= ${since}
        group by session_id
      )
      select
        percentile_cont(0.5) within group (order by extract(epoch from pressed - opened))
          filter (where pressed >= opened) as plan_to_press,
        percentile_cont(0.5) within group (order by extract(epoch from started - shown))
          filter (where started >= shown) as route_to_start
      from firsts`.execute(db);

    const choices = await sql<{ event: string; choice: string; count: number }>`
      select event, choice, count(*)::int as count
      from usage.flow_events
      where at >= ${since} and choice is not null and event = any(${[...FLOW_CHOICE_EVENTS]}::text[])
      group by event, choice
      order by event, count desc, choice`.execute(db);

    const walkthrough = await sql<{ started: number; finished: number; skipped: number }>`
      select
        count(distinct session_id) filter (where event = 'walkthrough_step' and choice = '1')::int as started,
        count(distinct session_id) filter (where event = 'walkthrough_step' and choice = '5')::int as finished,
        count(distinct session_id) filter (where event = 'walkthrough_skipped')::int as skipped
      from usage.flow_events where at >= ${since}`.execute(db);

    const t = totals.rows[0];
    const m = medians.rows[0];
    const w = walkthrough.rows[0];
    const seconds = (v: number | string | null | undefined): number | null =>
      v === null || v === undefined ? null : Math.round(Number(v));
    return {
      windowDays: FLOW_WINDOW_DAYS,
      sessions: t?.sessions ?? 0,
      events: t?.events ?? 0,
      steps: FLOW_FUNNEL_STEPS.map((event) => ({ event, sessions: stepCount.get(event) ?? 0 })),
      byVersion: byVersion.rows.map((r) => ({
        appVersion: r.version,
        updateDate: r.update_date,
        sessions: r.sessions,
        planOpened: r.opened,
        tripStarted: r.started,
      })),
      medianSeconds: {
        planToPress: seconds(m?.plan_to_press),
        routeToStart: seconds(m?.route_to_start),
      },
      choices: choices.rows,
      walkthrough: {
        started: w?.started ?? 0,
        finished: w?.finished ?? 0,
        skipped: w?.skipped ?? 0,
      },
      remindersOpened: t?.reminders ?? 0,
      referralOpened: t?.referral_opened ?? 0,
      referralShared: t?.referral_shared ?? 0,
    };
  }

  /** The website's visits of the last 7 days (migration 0098): views per page, video plays, and where views came from. */
  async site(now: Date): Promise<SiteSummary> {
    const db = this.db;
    const since = sql`${now}::timestamptz - make_interval(days => ${FLOW_WINDOW_DAYS})`;
    const views = await sql<{ page: string; views: number }>`
      select page, count(*)::int as views from usage.site_visits
      where at >= ${since} and kind = 'view' group by page order by views desc, page`.execute(db);
    const plays = await sql<{ plays: number }>`
      select count(*)::int as plays from usage.site_visits
      where at >= ${since} and kind = 'video_play'`.execute(db);
    const sources = await sql<{
      source: string;
      views: number;
      clicked: number;
      started: number;
      sent: number;
    }>`
      select coalesce(source, 'direct') as source,
             count(*) filter (where kind = 'view')::int as views,
             count(*) filter (where kind = 'cta_click')::int as clicked,
             count(*) filter (where kind = 'form_start')::int as started,
             count(*) filter (where kind = 'signup_sent')::int as sent
      from usage.site_visits
      where at >= ${since} and kind in ('view', 'cta_click', 'form_start', 'signup_sent')
      group by 1 order by views desc, sent desc, source limit 10`.execute(db);
    const steps = await sql<{ clicked: number; started: number; sent: number }>`
      select count(*) filter (where kind = 'cta_click')::int as clicked,
             count(*) filter (where kind = 'form_start')::int as started,
             count(*) filter (where kind = 'signup_sent')::int as sent
      from usage.site_visits where at >= ${since}`.execute(db);
    // Counts of rows only (migrations 0058, 0105, 0107): nobody is named, and the website's counts are never matched to a sign-up.
    const selfServe = await sql<{ registered: number; links: number; trials: number }>`
      select count(*) filter (where created_at >= ${since})::int as registered,
             count(*) filter (where created_at >= ${since} and trial_token_expires_at is not null)::int as links,
             count(*) filter (where trial_started_at >= ${since} and trial_company_id is not null)::int as trials
      from signups.testers`.execute(db);
    const campaigns = await sql<{ campaign: string; views: number }>`
      select campaign, count(*)::int as views from usage.site_visits
      where at >= ${since} and kind = 'view' and campaign is not null
      group by campaign order by views desc, campaign limit 10`.execute(db);
    return {
      windowDays: FLOW_WINDOW_DAYS,
      views: views.rows,
      videoPlays: plays.rows[0]?.plays ?? 0,
      sources: sources.rows,
      campaigns: campaigns.rows,
      steps: steps.rows[0] ?? { clicked: 0, started: 0, sent: 0 },
      selfServe: {
        registered: selfServe.rows[0]?.registered ?? 0,
        linksSent: selfServe.rows[0]?.links ?? 0,
        trialsStarted: selfServe.rows[0]?.trials ?? 0,
      },
    };
  }
}
