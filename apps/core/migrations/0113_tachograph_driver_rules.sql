-- Which set of drivers' hours rules a driver's card is checked against (docs/tachograph-download-scope.md, reading the files). The firm
-- chooses for each driver: the assimilated EU rules (most goods vehicles over 3.5 tonnes, and what a driver has until it is set), the GB
-- domestic rules for goods vehicles, or the domestic rules for a goods vehicle of 3.5 tonnes or under on the kinds of work that are not
-- held to the 11 hour duty limit. Nothing is read out of the files for it: it only says which checks are run when a manager opens the
-- driver's days, and it is not kept for a driver who has never been set.
create table tachograph.driver_rules (
  company_id uuid not null,
  driver_id uuid not null,
  rule_set text not null check (rule_set in ('assimilated', 'gb_domestic', 'gb_domestic_light_goods')),
  updated_at timestamptz not null,
  updated_by uuid,
  primary key (company_id, driver_id)
);

alter table tachograph.driver_rules enable row level security;
create policy company_rows on tachograph.driver_rules
  using (company_id = public.rls_company_id() or public.rls_platform_staff())
  with check (company_id = public.rls_company_id() or public.rls_platform_staff());
