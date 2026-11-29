-- A driver with no job still does a daily walk-round check, on a vehicle of the company they drive for: an owner-driver who
-- never makes a job for themselves, or a driver at the yard in the morning. The check screen needs the company's vehicles
-- (name only is used) to offer them, and filing the check looks the chosen vehicle up.
--
-- fleet.vehicles had two policies: the company's staff (0021_rls.sql) and a driver for a vehicle assigned to one of their own
-- unfinished jobs (0034). This adds a third, read-only: a driver may see the vehicles of a company they are an active
-- member of (fleet.driver_links), the same boundary the tachograph and check tables already use. A vehicle row holds a name,
-- registration, size and weight, top speed and the Euro VI flag: what a driver for that firm sees on a job anyway. Permissive
-- policies combine with OR, so company and platform access and the assigned-job rule are untouched. A driver sees nothing of
-- a company they were only invited to, or have left.
create policy member_driver_read on fleet.vehicles
  for select
  using (
    company_id in (
      select company_id from fleet.driver_links
      where driver_id = public.rls_driver_id() and status = 'active'
    )
  );
