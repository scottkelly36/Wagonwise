-- Which vehicle a driver takes out when they have no job (docs/history/log.md, "Daily check without a job").
--
-- A firm gives each driver a regular vehicle. A driver can read that vehicle, and only that one, besides the vehicle on a job
-- (migration 0034). Two exceptions the firm controls:
--   - a temporary cover (a replacement or a hire while their own is being fixed) with an end date: while it lasts it is the one
--     they see, and the day after it ends they are back on their regular vehicle without anyone remembering to change it;
--   - a firm setting, "drivers may check any vehicle" (checks.settings), for a yard where drivers take whatever lorry is free.
-- And a firm with exactly one vehicle needs no assignment: every driver there is in that one.
-- A walk-round check is a record, so the choice of vehicle is the firm's, not a free pick by the driver.
alter table fleet.driver_links
  add column usual_vehicle_id uuid references fleet.vehicles (id) on delete set null,
  add column cover_vehicle_id uuid references fleet.vehicles (id) on delete set null,
  -- The last day (UK) of the cover. A cover vehicle that is deleted leaves its date behind, which does nothing without it.
  add column cover_until date,
  add column vehicle_set_by uuid,
  add column vehicle_set_at timestamptz,
  add constraint driver_links_cover_has_end check (cover_vehicle_id is null or cover_until is not null);

alter table checks.settings add column drivers_pick_any_vehicle boolean not null default false;

-- How many vehicles a company has, answered for the driver's policy below without reading the vehicles themselves: a policy on a
-- table that counts the same table would loop, so this runs as the owner (which skips RLS), like fleet.company_for_code (0028).
create function fleet.company_has_one_vehicle(p_company uuid) returns boolean
  language sql stable security definer
  set search_path = fleet, pg_temp
  as $$ select count(*) = 1 from fleet.vehicles where company_id = p_company $$;

grant execute on function fleet.company_has_one_vehicle(uuid) to wagonwise_app;

-- Read-only policies for a driver, alongside the company's and the one for a vehicle on their own job. They combine with OR.
-- 1. Their regular vehicle, or while a cover lasts the cover vehicle.
create policy assigned_vehicle_read on fleet.vehicles
  for select
  using (
    id in (
      select case
               when l.cover_vehicle_id is not null
                and l.cover_until >= (now() at time zone 'Europe/London')::date
               then l.cover_vehicle_id
               else l.usual_vehicle_id
             end
      from fleet.driver_links l
      where l.driver_id = public.rls_driver_id() and l.status = 'active'
    )
  );

-- 2. Every vehicle of a firm that lets its drivers check any vehicle.
create policy any_vehicle_read on fleet.vehicles
  for select
  using (
    company_id in (
      select l.company_id
      from fleet.driver_links l
      join checks.settings s on s.company_id = l.company_id
      where l.driver_id = public.rls_driver_id() and l.status = 'active' and s.drivers_pick_any_vehicle
    )
  );

-- 3. The only vehicle of a firm that has just one.
create policy only_vehicle_read on fleet.vehicles
  for select
  using (
    company_id in (
      select l.company_id from fleet.driver_links l
      where l.driver_id = public.rls_driver_id() and l.status = 'active'
    )
    and fleet.company_has_one_vehicle(company_id)
  );
