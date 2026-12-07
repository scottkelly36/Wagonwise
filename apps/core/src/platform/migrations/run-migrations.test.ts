import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runMigrations } from './run-migrations.js';

const migrationsDir = fileURLToPath(new URL('../../../migrations', import.meta.url));

/**
 * Real Postgres/PostGIS via Testcontainers, not a mock — this is the check that would have
 * caught the M1.2-era "fails open" defects if it had existed then. One container for the whole
 * file: migrations are cheap enough that per-test containers would only slow the suite down.
 */
describe('runMigrations', () => {
  let container: StartedPostgreSqlContainer;
  let pool: Pool;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgis/postgis:16-3.4').start();
    pool = new Pool({ connectionString: container.getConnectionUri() });
  }, 120_000);

  afterAll(async () => {
    await pool.end();
    await container.stop();
  });

  it('applies every migration in order: schemas, outbox tables, PostGIS, identity/routing tables', async () => {
    const result = await runMigrations(pool, migrationsDir);
    expect(result.applied).toEqual([
      '0001_init.sql',
      '0002_identity.sql',
      '0003_routing.sql',
      '0004_route_plans.sql',
      '0005_hazards.sql',
      '0006_active_trips.sql',
      '0007_feedback.sql',
      '0008_identity_devices.sql',
      '0009_route_plans_geography.sql',
      '0010_routing_restriction_overrides.sql',
      '0011_identity_driver_lifecycle.sql',
      '0012_identity_admin_flag.sql',
      '0013_congestion.sql',
      '0014_companies.sql',
      '0015_identity_company_id.sql',
      '0016_parking.sql',
      '0017_route_options.sql',
      '0018_identity_scopes.sql',
      '0019_fleet.sql',
      '0020_staff.sql',
      '0021_rls.sql',
      '0022_staff_audit.sql',
      '0023_staff_lockout_index.sql',
      '0024_staff_bootstrap_invite.sql',
      '0025_drop_driver_admin_scopes.sql',
      '0026_jobs.sql',
      '0027_jobs_one_active_per_driver.sql',
      '0028_fleet_driver_links.sql',
      '0029_drop_identity_drivers_company_id.sql',
      '0030_jobs_driver_rls.sql',
      '0031_jobs_proof_of_delivery.sql',
      '0032_jobs_positions.sql',
      '0033_hazards_moderation.sql',
      '0034_fleet_vehicles_assigned_driver_read.sql',
      '0035_route_plans_maneuvers.sql',
      '0036_places.sql',
      '0037_jobs_multi_stop.sql',
      '0038_company_photo_retention.sql',
      '0039_billing_details.sql',
      '0040_billing_plans.sql',
      '0041_billing_invoices.sql',
      '0042_billing_company_read.sql',
      '0043_checks_templates.sql',
      '0044_checks_checks.sql',
      '0045_checks_defect_handling.sql',
      '0046_checks_settings.sql',
      '0047_checks_retention.sql',
      '0048_billing_costs.sql',
      '0049_fleet_vehicle_registration.sql',
      '0050_maintenance.sql',
      '0051_maintenance_reminders.sql',
      '0052_maintenance_repairs.sql',
      '0053_jobs_assignment_notice.sql',
      '0054_driver_hours_sharing.sql',
      '0055_jobs_customer_price.sql',
      '0056_costing_fuel.sql',
      '0057_costing_inputs.sql',
      '0058_signups.sql',
      '0059_hours_status_breaks.sql',
      '0060_parking_details.sql',
      '0061_seed_osm_parking.sql',
      '0062_parking_reports.sql',
      '0063_parking_kind.sql',
      '0064_seed_osm_laybys.sql',
      '0065_uk_numbers_one_form.sql',
      '0066_osm_note_hgv_parking.sql',
      '0067_driver_names.sql',
      '0068_tester_invites.sql',
      '0069_parking_edit_suggestions.sql',
      '0071_hazards_osm.sql',
      '0072_seed_osm_hazards.sql',
      '0073_feedback_resolved.sql',
      '0074_speed_cameras.sql',
      '0075_seed_osm_speed_cameras.sql',
      '0076_public_places.sql',
      '0077_sos.sql',
      '0078_maintenance_text_reminders.sql',
      '0079_fuel_prices.sql',
      '0080_tester_launch_email.sql',
      '0081_driver_passwords.sql',
      '0082_federated_identities.sql',
      '0083_closures.sql',
      '0084_sales.sql',
      '0085_audit_history.sql',
      '0086_route_plan_weight_limit.sql',
      '0087_vehicle_top_speed.sql',
      '0088_vehicle_euro_vi.sql',
      '0089_delivery_signatures.sql',
      '0090_announcements.sql',
      '0091_announcement_push.sql',
      '0092_route_plan_avoids_tolls.sql',
      '0093_driver_trip_weeks.sql',
      '0094_trip_reminders.sql',
      '0095_flow_events.sql',
      '0096_flow_event_update_date.sql',
      '0097_referrals.sql',
      '0098_site_visits.sql',
      '0099_company_account_state.sql',
      '0100_company_account_emails.sql',
      '0101_account_automation.sql',
      '0102_portal_events.sql',
      '0103_research_contact.sql',
      '0104_payments.sql',
      '0105_signup_trial.sql',
      '0106_password_resets.sql',
      '0107_signup_trial_link.sql',
      '0108_billing_draft_runs.sql',
      '0109_tachograph_files.sql',
      '0110_tachograph_reminders.sql',
      '0111_tachograph_card_identity.sql',
      '0112_tachograph_card_activity.sql',
      '0113_tachograph_driver_rules.sql',
      '0114_driver_vehicle_assignment.sql',
      '0115_site_visit_steps.sql',
    ]);

    const { rows: schemas } = await pool.query<{ schema_name: string }>(
      `select schema_name from information_schema.schemata
       where schema_name in ('identity', 'routing', 'hazards', 'feedback', 'outbox', 'congestion', 'companies')
       order by schema_name`,
    );
    expect(schemas.map((row) => row.schema_name)).toEqual([
      'companies',
      'congestion',
      'feedback',
      'hazards',
      'identity',
      'outbox',
      'routing',
    ]);

    const { rows: outboxTables } = await pool.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'outbox' order by table_name`,
    );
    expect(outboxTables.map((row) => row.table_name)).toEqual(['events', 'handled']);

    const { rows: identityTables } = await pool.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'identity' order by table_name`,
    );
    expect(identityTables.map((row) => row.table_name)).toEqual([
      'devices',
      'driver_credentials',
      'drivers',
      'federated_identities',
      'invite_codes',
      'otp_codes',
      'sessions',
    ]);

    const { rows: routingTables } = await pool.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'routing' order by table_name`,
    );
    expect(routingTables.map((row) => row.table_name)).toEqual([
      'active_trips',
      'driver_trip_weeks',
      'reroute_alerts',
      'restriction_overrides',
      'route_plans',
      'vehicle_profiles',
    ]);

    const { rows: hazardsTables } = await pool.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'hazards' order by table_name`,
    );
    expect(hazardsTables.map((row) => row.table_name)).toEqual(['moderation_decisions', 'reports']);

    const { rows: feedbackTables } = await pool.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'feedback' order by table_name`,
    );
    expect(feedbackTables.map((row) => row.table_name)).toEqual(['notes', 'research_consent']);

    const { rows: congestionTables } = await pool.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'congestion' order by table_name`,
    );
    expect(congestionTables.map((row) => row.table_name)).toEqual(['reports']);

    const { rows: companiesTables } = await pool.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'companies' order by table_name`,
    );
    expect(companiesTables.map((row) => row.table_name)).toEqual([
      'account_email_log',
      'account_settings',
      'account_state_log',
      'companies',
      'staff_accounts',
      'staff_audit',
      'staff_challenges',
      'staff_invites',
      'staff_password_resets',
      'staff_recovery_codes',
      'staff_sessions',
    ]);

    // P2-M2.8: dropped in favour of fleet.driver_links, which can hold several companies.
    const { rows: driverColumns } = await pool.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema = 'identity' and table_name = 'drivers' and column_name = 'company_id'`,
    );
    expect(driverColumns).toHaveLength(0);

    const { rows: extensions } = await pool.query<{ extname: string }>(
      "select extname from pg_extension where extname = 'postgis'",
    );
    expect(extensions).toHaveLength(1);
  }, 20_000); // Applying nine real migrations can outlast vitest's 5s default under a heavily
  // loaded machine — this suite now runs a dozen-plus Testcontainers Postgres instances
  // concurrently (M6.7 added another), and this is genuine DB work, not a hung test.

  it('is idempotent: re-running once everything is applied does nothing', async () => {
    const first = await runMigrations(pool, migrationsDir);
    expect(first.applied).toEqual([]); // already applied by the previous test

    const second = await runMigrations(pool, migrationsDir);
    expect(second.applied).toEqual([]);
  });

  it('records every applied migration in public.schema_migrations', async () => {
    const { rows } = await pool.query<{ id: string }>(
      'select id from public.schema_migrations order by id',
    );
    expect(rows.map((row) => row.id)).toEqual([
      '0001_init.sql',
      '0002_identity.sql',
      '0003_routing.sql',
      '0004_route_plans.sql',
      '0005_hazards.sql',
      '0006_active_trips.sql',
      '0007_feedback.sql',
      '0008_identity_devices.sql',
      '0009_route_plans_geography.sql',
      '0010_routing_restriction_overrides.sql',
      '0011_identity_driver_lifecycle.sql',
      '0012_identity_admin_flag.sql',
      '0013_congestion.sql',
      '0014_companies.sql',
      '0015_identity_company_id.sql',
      '0016_parking.sql',
      '0017_route_options.sql',
      '0018_identity_scopes.sql',
      '0019_fleet.sql',
      '0020_staff.sql',
      '0021_rls.sql',
      '0022_staff_audit.sql',
      '0023_staff_lockout_index.sql',
      '0024_staff_bootstrap_invite.sql',
      '0025_drop_driver_admin_scopes.sql',
      '0026_jobs.sql',
      '0027_jobs_one_active_per_driver.sql',
      '0028_fleet_driver_links.sql',
      '0029_drop_identity_drivers_company_id.sql',
      '0030_jobs_driver_rls.sql',
      '0031_jobs_proof_of_delivery.sql',
      '0032_jobs_positions.sql',
      '0033_hazards_moderation.sql',
      '0034_fleet_vehicles_assigned_driver_read.sql',
      '0035_route_plans_maneuvers.sql',
      '0036_places.sql',
      '0037_jobs_multi_stop.sql',
      '0038_company_photo_retention.sql',
      '0039_billing_details.sql',
      '0040_billing_plans.sql',
      '0041_billing_invoices.sql',
      '0042_billing_company_read.sql',
      '0043_checks_templates.sql',
      '0044_checks_checks.sql',
      '0045_checks_defect_handling.sql',
      '0046_checks_settings.sql',
      '0047_checks_retention.sql',
      '0048_billing_costs.sql',
      '0049_fleet_vehicle_registration.sql',
      '0050_maintenance.sql',
      '0051_maintenance_reminders.sql',
      '0052_maintenance_repairs.sql',
      '0053_jobs_assignment_notice.sql',
      '0054_driver_hours_sharing.sql',
      '0055_jobs_customer_price.sql',
      '0056_costing_fuel.sql',
      '0057_costing_inputs.sql',
      '0058_signups.sql',
      '0059_hours_status_breaks.sql',
      '0060_parking_details.sql',
      '0061_seed_osm_parking.sql',
      '0062_parking_reports.sql',
      '0063_parking_kind.sql',
      '0064_seed_osm_laybys.sql',
      '0065_uk_numbers_one_form.sql',
      '0066_osm_note_hgv_parking.sql',
      '0067_driver_names.sql',
      '0068_tester_invites.sql',
      '0069_parking_edit_suggestions.sql',
      '0071_hazards_osm.sql',
      '0072_seed_osm_hazards.sql',
      '0073_feedback_resolved.sql',
      '0074_speed_cameras.sql',
      '0075_seed_osm_speed_cameras.sql',
      '0076_public_places.sql',
      '0077_sos.sql',
      '0078_maintenance_text_reminders.sql',
      '0079_fuel_prices.sql',
      '0080_tester_launch_email.sql',
      '0081_driver_passwords.sql',
      '0082_federated_identities.sql',
      '0083_closures.sql',
      '0084_sales.sql',
      '0085_audit_history.sql',
      '0086_route_plan_weight_limit.sql',
      '0087_vehicle_top_speed.sql',
      '0088_vehicle_euro_vi.sql',
      '0089_delivery_signatures.sql',
      '0090_announcements.sql',
      '0091_announcement_push.sql',
      '0092_route_plan_avoids_tolls.sql',
      '0093_driver_trip_weeks.sql',
      '0094_trip_reminders.sql',
      '0095_flow_events.sql',
      '0096_flow_event_update_date.sql',
      '0097_referrals.sql',
      '0098_site_visits.sql',
      '0099_company_account_state.sql',
      '0100_company_account_emails.sql',
      '0101_account_automation.sql',
      '0102_portal_events.sql',
      '0103_research_contact.sql',
      '0104_payments.sql',
      '0105_signup_trial.sql',
      '0106_password_resets.sql',
      '0107_signup_trial_link.sql',
      '0108_billing_draft_runs.sql',
      '0109_tachograph_files.sql',
      '0110_tachograph_reminders.sql',
      '0111_tachograph_card_identity.sql',
      '0112_tachograph_card_activity.sql',
      '0113_tachograph_driver_rules.sql',
      '0114_driver_vehicle_assignment.sql',
      '0115_site_visit_steps.sql',
    ]);
  });
});

describe('runMigrations: a failing migration', () => {
  let container: StartedPostgreSqlContainer;
  let pool: Pool;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgis/postgis:16-3.4').start();
    pool = new Pool({ connectionString: container.getConnectionUri() });
  }, 120_000);

  afterAll(async () => {
    await pool.end();
    await container.stop();
  });

  it('rolls back a bad file entirely and leaves it unrecorded, so a fix can re-run it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wagonwise-bad-migration-'));
    writeFileSync(
      join(dir, '0001_bad.sql'),
      'create table public.should_not_exist (id int); select 1 / 0;',
    );

    await expect(runMigrations(pool, dir)).rejects.toThrow(/0001_bad\.sql failed, rolled back/);

    const { rows: applied } = await pool.query('select id from public.schema_migrations');
    expect(applied).toEqual([]);

    const { rows: leaked } = await pool.query<{ table_name: string }>(
      `select table_name from information_schema.tables where table_name = 'should_not_exist'`,
    );
    expect(leaked).toEqual([]); // the whole file's DDL rolled back, not just the failing statement
  });
});
