-- Steps towards signing up on the website, counted the same way as page views (docs/modules.md, "Website visits"): a start-trial
-- button was pressed, the sign-up form was started, the form was sent. Each is one anonymous row (no cookie, no address, no id that
-- follows a person), sharing the visit's source and campaign, so the portal can show which link brings interest. Nothing here is
-- stored on the sign-up itself.
--
-- To undo: delete from usage.site_visits where kind not in ('view', 'video_play'); then put the old check back (the two kinds).
alter table usage.site_visits drop constraint site_visits_kind_check;
alter table usage.site_visits
  add constraint site_visits_kind_check
  check (kind in ('view', 'video_play', 'cta_click', 'form_start', 'signup_sent'));
