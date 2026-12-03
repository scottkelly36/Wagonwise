# Privacy: what changed, and what still needs doing (2026-11-04)

Not legal advice. This is the list to take to a solicitor and to use when filling the store forms. The published notice is
`sites/landing/privacy/index.html`; the in-app summary is `apps/driver-app/src/app/consent.tsx`.

## What the notice now says that it did not (last updated 4 November 2026)

- **SOS:** a row in section 2, a bullet in section 3 and section 4, and the roles in section 1. What is sent (name, how the driver signs
  in, vehicle, job, position, three words, time), to whom (the company the driver drives for, by email and a portal alert), how long
  (30 days after it closes; deleted with the account), and that WagonWise does not contact the emergency services.
- **Places a driver marks,** including Share with all drivers and the three-reports rule.
- **Walk-round checks:** a row, with the company's retention (1 to 120 months, 12 by default). **A check that found a defect is always kept at least 15 months** (the legal minimum for drivers' defect reports in DVSA's guide, 2026-11-08), so the notice says so; a check with nothing wrong goes at the company's choice.
- **Staff mobile number** (for text reminders) in the staff row.
- **Fuel stations** added to what the driver's position is used for.
- **Services:** what3words and DVSA added to the table; Resend and ClickSend now also cover SOS emails and maintenance reminders. A
  paragraph says the Met Office, National Highways, GOV.UK fuel prices and OpenStreetMap are open data we fetch for everyone, so none
  of a driver's data goes to them (checked: the Met Office client fetches the national warning feed and matches position on our side).
- **The in-app "Before you start" screen** said a trip position is stored for up to 30 days. It is not (only the planned route is kept
  for 30 days; `lastPosition` is never written), so the screen now says that. It also now mentions SOS, shared places, check records,
  and links to the notice. This is JavaScript only and goes out over the air with the next `release` label.

## Decisions for the owner

- **Existing drivers are asked again, once** (owner, 2026-11-04). Not by clearing `consentedAt` on the server: the app keeps a cached copy of the
  driver and never refetches it, so clearing would not reach anyone already signed in, and it would wipe the record of when they first
  accepted. Instead the app keeps the version of the text each driver accepted on the phone (`CONSENT_VERSION` in
  `lib/consent-version.ts`, now `2026-11-04`) and shows the screen on the next launch when it is missing or older; accepting records
  the new date on the server as before. **Change `CONSENT_VERSION` whenever the text changes in a way drivers should be asked about
  again.** A driver signing in on another phone sees it once there too. **Ship this with the new text, never before it** (it is the
  same change), or drivers are asked to accept the old text again.
- **The notice goes live when the landing site is deployed** (not with core or the app).

## For the solicitor

- Who is the **controller for SOS**: WagonWise (the driver asks for it, we send it) or the company (it receives and acts on it)? The
  notice says the company is, and that we act for it. Check, and whether SOS needs its own lawful basis (vital interests is one to
  ask about) rather than the wording used in section 4.
- **Places shared with all drivers:** WagonWise as controller; is "never your name" enough given that a place near someone's home or
  yard can point to them?
- **Walk-round check records** survive account deletion (the company's records). Fine as a company record? The notice says so.
- **Position of a driver with no company who presses SOS:** nothing is stored or sent; the sheet shows the three words to read out.
- The `[brackets]` still in the notice and the DPA, and registering with the ICO.

## DPA and DPIA (company contract)

Add: SOS alerts and check records as data WagonWise handles for the company; what3words and DVSA as sub-processors (and the DVSA
point that only a registration number goes); the 30-day deletion of closed SOS alerts; check retention set by the company; the
staff mobile number for text reminders. A DPIA should now cover SOS (location plus identity, sent by email) and shared places.

## Sales notebook (added 2026-11-08)

WagonWise now keeps its own list of the firms it is approaching (`sales.prospects` and `sales.entries`; platform staff only, in the
admin portal). It holds business contact details copied from public sources (a firm's name, town, phone number, mailbox, the person
to ask for) and the owner's own notes of each call or message. Some of the firms are sole traders or partnerships, so their details
are personal data. It is not drivers' data and never touches the app.

- **A firm that asks not to be contacted is kept for good** (its name and the fact of the request), so it is never contacted again by
  mistake. It cannot be deleted from the page; its phone number and mailbox can be removed. Any other firm and its log can be deleted.
- **Add to the DPIA and the records of processing:** a prospects list, held by WagonWise for its own sales, from public directories
  and company websites, kept while a firm is a prospect.
- **Questions for the solicitor:** do the people on this list need to be told where their details came from, and where (the cold
  message's opt-out line is the first contact)? Is "kept for good" enough for the opt-out record? How long should a firm that never
  replied stay on the list?

## Audit pack history (added 2026-11-08)

The audit pack (Compliance) shows who changed a defect's status and who entered or corrected a maintenance date. The history is kept in
`checks.defect_events` and `maintenance.date_changes` as the staff account's id and a time, never a name; the name is looked up when a pack is
made, so a person who has left shows as "Someone no longer on the account". Staff are the company's own employees acting for the company.
A check's defect history is deleted with the check: a check that found a defect after the longer of the company's retention and 15 months. The date changes are
**not** deleted by any retention rule today. Question for the solicitor: how long should they be kept? The pack can be handed to an inspector
or another third party by the company; the notice does not need to change for that, but the company should know the names are in it.

## Tachograph files (added 2026-11-26)

Notice, section 1, 2, 4 and 7, and the delete-account page, now cover them. Company is controller, WagonWise processor; held only by
DigitalOcean. **For the solicitor:** the files stay with the company when a driver deletes their account (legal duty to keep); a driver must
be told by the company (terms draft, 4.4); whether the app notice is enough for the driver. Draft terms and processing: `terms-draft.md`.

**Reading the card file (2026-11-27, migration 0111):** from a driver card file we also keep the card number, the holder's name, the day the card
runs out and which generations the file holds, so the portal can flag a card that is running out or a file with another person's name. Not kept:
the birth date and the issuing authority. Each is already in the file we hold, so no new kind of data, but it is a new stored copy: the notice's
table of what we hold now says so. Files received earlier have none. For the DPIA and the solicitor.

**Showing the days (2026-11-28, no migration):** when someone who may manage the fleet opens a driver's page, the portal reads that driver's
card files (the stored bytes) and shows each day's driving, other work, availability and rest to the minute, the card out and entered-by-hand
time, and the distance, for a fortnight at a time. Nothing new is stored: it is read from the file we already hold, on demand, so it also
works for files received before the activity was read, and there is no second copy to keep in step with the retention. What is new is what a
manager can see at a glance: a driver's working pattern. The file always held it, and the firm could read it in any download tool, but the
portal now lays it out. The staff route is for `manage_fleet` only. Times are shown in UTC, the day a card record is kept for. For the DPIA and
the solicitor. The notice a driver sees before sending said WagonWise "does not open the file"; from 2026-11-30 it says WagonWise reads it to
show the company the card details, driving and rest times and possible breaches of the driving limits (`TACHOGRAPH_WORDING_VERSION` 2, stored
with each file sent; files sent under 1 saw the old line).

**Reading the activity on the card file (2026-11-28, migration 0112):** from a driver card file we also keep the first and last day it holds
records for and the number of those days on which the card was in use for driving, work or availability, so the portal can show what period a
file covers. This is more personal than the card number: it is a count of a person's working days. It is still only a count and two dates:
not the times, the distances, the rests or the vehicles, which stay in the file we already hold. Same basis and same retention as the file
(deleted with it). Files received earlier have none. The notice's table says so. For the DPIA (a count of days worked is a pattern of work)
and the solicitor.

## Store forms (match the notice)

- **Google Play Data safety:** precise location (collected, shared with the company on a job and on SOS, not for ads), email and
  phone number, name, photos (delivery and check photos), files (a tachograph driver card file the driver chooses to send to a company, from
  2026-11-26), user content (reports, places, feedback), device ids (push token). Encrypted in
  transit; deletion available in the app and at `/delete-account`.
- **Apple privacy labels:** the same list, plus contact info for sign-in; location is linked to the user. Not tracking.
- **Flow events (2026-11-17, `flow-tracking-plan.md`):** Play: "App activity: app interactions", collected, not shared, for analytics,
  optional. Apple: "Usage data: product interaction", **not linked** to the user, for analytics; still not tracking (first party, no
  advertising). Change both before the app release that sends them.

## Portal tracking (added 2026-11-23)

- **What:** which portal pages a company's staff open, and for four forms (add a vehicle, make a job, invite a colleague, invite a driver) when one is started, sent or left part-way and which field showed what kind of problem (the lists are `PORTAL_PAGES`, `PORTAL_FORM_FIELDS` and `PORTAL_PROBLEMS` in `packages/contracts`). **Never anything typed.** A random session id made in the browser when the portal opens, and **the company; not the person**. WagonWise's own staff are not tracked. 90 days at most.
- **Why the company is kept:** so a firm that tried to add a vehicle three times and stopped can be rung, which is the point for a firm on a trial (the owner's decision, 2026-11-23, as proposed).
- **Basis:** legitimate interests (improving the portal and helping firms set up). No opt-out is built: the people are staff using a business tool, nothing is stored on their computer (the session id is in memory only) and nothing identifies them. **For the solicitor:** is that enough, or should there be an opt-out as the app has? And check the ICO's current analytics guidance (PECR as amended by the Data (Use and Access) Act 2025): not checked against the Act's text here.
- **Privacy notice, a paragraph to add:** "When your staff use the WagonWise portal we record which pages they open and, for a few forms, when a form is started, sent or left and which field showed a problem, such as 'left empty'. We never record what is typed. We link this to your company, not to the person, and keep it for 90 days. We use it to improve the portal and to help new customers get set up."
- **DPIA:** a short row: low risk; the main risk is the fixed lists growing to include something identifying, which the contract test guards against.

## Market research contact (added 2026-11-23)

- **What:** an optional switch in the portal's Settings: "WagonWise may contact me from time to time to ask for feedback, to help improve the system." Stored per person: yes or no, the date, the version of the wording shown, and the company. Append-only, so it can be shown what a person agreed to and when they changed their mind.
- **Never a condition:** unticked until the person ticks it; using WagonWise does not depend on it; one click withdraws it; nobody is contacted for research unless their latest answer is yes to the current wording. Existing customers' staff are **not emailed to ask**: they see the switch in Settings and a one-time note on the Overview.
- **Off until you say:** `RESEARCH_CONTACT_ENABLED` is false, so the switch is hidden and answers are refused. **For the solicitor:** the wording; how it sits beside the privacy notice and the terms (it should not be part of the terms checkbox); what basis to give for contacting (consent is what is recorded); and whether a withdrawal link is needed in every research email once any are sent. This file is not legal advice.
- **Privacy notice, a paragraph to add:** "If you tick the box in your Settings, we may contact you from time to time to ask for feedback and to help improve WagonWise. We keep your answer, the date and the wording you saw. You can change your mind at any time in Settings and we will not contact you for this again. Using WagonWise does not depend on it."
- **Withdrawal records:** the rows are kept (they are the evidence of what was agreed and when it was withdrawn); a person who leaves a company drops off the list because their account no longer exists. Say how long the rows are kept once the retention schedule is settled.

## Flow events (added 2026-11-17)

- **What:** which steps a driver reaches and the fixed choices made on them (`FLOW_EVENT_CHOICES` in `packages/contracts`). No position,
  place, search text or three words; no driver, account or device id: a random session id made when the app opens. 90 days at most.
- **Basis:** legitimate interests (improving the app), stated in the notice (section 2's table and section 4), with an opt-out on the
  More tab, on by default. No consent is asked.
- **For the solicitor:** does storing the queue on the phone fall under PECR's storage rule, and does the analytics exception added by
  the Data (Use and Access) Act 2025 cover it with the notice and the opt-out as they are? Not checked against the Act's text here.
- **DPIA:** a short row: anonymous, low risk; the main risk is the fixed lists growing to include something identifying, which the
  contract test guards against.
- When password, Google and Apple sign-in ships (on hold until after the app release): add Google and Apple as sign-in services,
  the email address as the sign-in, and a note that passwords are stored scrambled.

**Checking the days against the driving limits (2026-11-28, no migration):** the same page now marks driving that is past 4 hours 30 without a
break, the daily limit, or the weekly and fortnightly limits as a "possible infringement", on the bars, in a list and in a week-by-week line.
Nothing new is stored: it is worked out from the file when a manager opens the driver. This is an evaluation of a named person's working
time, not just a display of it, and a wrong red mark on a named driver is a real harm, so the wording is "possible", "from the card files, not
the legal record", it says what is not checked (rest, working time, other rule sets, exemptions), and it never says a driver kept to the rules.
It is built from the rules and tried on written cases, not yet against a reference analysis of a real card. For the DPIA (automated
evaluation of a driver's hours), the solicitor, and the driver notice in the app (still to be decided by the owner).

**A driver can read the vehicle they have been given (2026-11-29, migration 0114):** so a driver with no job can do their daily walk-round check, a manager gives each driver a regular vehicle (and, for a few days, a cover), and a driver may read that vehicle, which migration 0034's rule ("only a vehicle on one of your own unfinished jobs") did not allow. A firm with a single vehicle shows it to its drivers, and a firm that turns on "Drivers may check any vehicle" shows them all of its vehicles (off by default). A vehicle row is a name, registration, size, weight, top speed and the Euro VI flag: what a driver for that firm sees on a job anyway, and nothing about a person. The assignment itself (`fleet.driver_links`: which vehicle, a cover and its last day, who set it and when) is a small new record about a named driver, held under the same row-level security as the rest of the link and removed with it. No new data is collected from the driver and the notice needs no new row. A driver sees nothing of a company they were only invited to or have left. Row-level security, not the app, enforces it (proved against real Postgres, each policy switched off in turn). The first version of this let every driver read their firm's whole vehicle list; the owner turned that down because it also let a check be filed against a vehicle the driver was not in.

**GB domestic rules for a driver (2026-11-29, migration 0113):** a manager can set, for each driver, which rules their card is checked against: the assimilated EU
rules (the default), the GB domestic rules for goods vehicles, or the domestic rules without the duty limit. The setting (`tachograph.driver_rules`: company, driver, the
choice, who set it and when) is a small new record about a named driver and sits with the firm's other tachograph settings under the same row-level security. The domestic
rules replace the EU checks for that driver and mark driving past 10 hours, and time on duty past 11 hours, in a working day as possible infringements, with the same
wording and the same limits as above. Still worked out each time from the file, not stored. The rule choice is the firm's: the card does not say which rules a journey was
under, so a wrong choice gives wrong marks, which the portal says beside the choice. Same points for the DPIA and the solicitor, and the legal reading of the domestic
rules (from GOV.UK and the Drivers' Hours (Goods Vehicles) (Modifications) Order 1986) should be checked by someone trained in drivers' hours. Tried only on cases written from
the rules and seen in the portal with made-up data; nothing compared with a reference analysis of a real card.

**Rest as well as driving (2026-11-29, no migration):** the same page now also marks a daily rest of 9 hours that the files do not show within 24 hours of
the last, more than three daily rests under 11 hours between weekly rests, and a weekly rest that did not start within six days of the last, as
possible infringements. Still worked out each time from the file and not stored. A missing rest is a judgement on what the card does not show, and
time not known could have been the rest, so these are reported only where the files hold all of the period and time not known counts towards the
rest; time with two drivers is left out. The same wording applies ("possible", "from the card files, not the legal record", what is not checked).
Same points for the DPIA and the solicitor as the driving limits. Tried only on cases written from the rules: the one real-format sample has only
one readable day with driving or work, so it says almost nothing about these checks, and nothing has been compared with a reference analysis of a real
card. A rest on a ferry or train is recorded on the card like any other activity, so rests split by up to two stretches of an hour in all are counted
as one (every driver is given that benefit), and a driving flag on the last day of a file, which ran the last activity on to midnight, was corrected.
