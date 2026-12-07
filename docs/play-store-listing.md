# Google Play listing: draft answers

**A draft for the owner to check and paste into Play Console, not legal advice.** Written 2026-10-11 from the code and
config (`apps/driver-app/app.config.ts`, the consent screen, the server modules), not from the built app. Before submitting:
open the uploaded build in Play Console (App bundle explorer, Permissions) and make sure this list matches what Google sees,
and have the solicitor read the Data safety answers against the final privacy notice. **Over-declaring is safer than
under-declaring**: a mismatch between the form and what the app does is a common reason for rejection or removal.

Package: `com.wagonwise.driverapp`. Developer account: personal, so a closed test (about 12 testers opted in for 14
continuous days) comes before production access. The company now exists (WagonWise Ltd, company number 17530209), but the
Google account is still personal: as far as I know Google does not convert a personal account, so an organisation account would need its own
D-U-N-S number and a fresh closed test. Not worth it unless the personal account is a problem.

## Before the app content section can be finished

- A **public privacy policy page** (the web address goes in the form). The landing page can host it. Needs the company name,
  number and address: WagonWise Ltd, company number 17530209 (the page names it); the registered office is 5 Portland Terrace, Hexham NE46 3DT
  (on the privacy page).
- A **public page for deleting an account** (Play wants a web address as well as the in-app option). The app already has
  Delete account on the More tab; the page says how to ask for the same by email, and what is kept (see the consent screen).
- A **reviewer login**: the app needs sign-in (an email and password, then a code emailed to that address), so Google's and Apple's reviewers
  need a working account and instructions in the App access section. Create a test driver and keep its mailbox usable (see below).
- A contact email shown on the listing.

## App access instructions for Google's and Apple's reviewers

**Updated 2026-11-22: the sign-in changed after the first release.** The app now signs in with an **email address and a password**, then a **six-digit code emailed to that address**; there is no invite code any more. The live server says so (`GET /identity/sign-in-options` answers `passwordSignIn: true`, `inviteRequired: false`, `google: false`, `apple: false`), and a new driver creates an account in the app with an email, a password and the emailed code. The earlier text on this page ("there is no password", the invite-code step) was written before that and is replaced below. Google and Apple sign-in buttons do not exist yet, so Apple's rule about also offering Sign in with Apple does not apply.

Reviewers cannot read an inbox or a phone you control, and the emailed code is a second step they cannot skip. So the instructions must give them a way to get the code. **The simplest honest option is a mailbox the reviewers can open**: a dedicated address (for example reviewer@wagon-wise.co.uk), with its webmail address and password written in the review form, **no two-step login on that mailbox itself**, and the mailbox password changed after review. Never put these in chat or in the repo; type them straight into Play Console and App Store Connect.

To make the account: install the app, tap Create an account, and sign up with the reviewer address and a password you choose (no invite code). Give the app password and the mailbox password to the reviewers; keep them different.

**The review account (owner chose this on 2026-11-29; built, off unless set).** Core has two settings, `REVIEW_ACCOUNT_EMAIL` and `REVIEW_ACCOUNT_CODE` (six digits), both or neither (one alone stops the boot). For that one address only, and only **after the right password**, the sign-in code is the known one and nothing is emailed. It is not a way round the password: a wrong password still stores no code and still locks the account after five; the code still expires after ten minutes, works for one sign-in, and is refused after five wrong guesses; the account has to exist already; and sign-up, password reset and the code-only routes still send a real code to the real inbox (the known code does not work on them). Core logs a warning at every start while it is set. Tests: `identity/application/review-account.test.ts` and `config.test.ts`.

To use it: (1) make the account the ordinary way, in the app, with an address you can read once (a real code is emailed to it at sign-up) and a password you choose; (2) set the two variables on core's host (DigitalOcean) and redeploy; (3) type the address and password into App Store Connect's sign-in fields and the code into the notes (below); (4) when Apple has approved, remove both variables and redeploy, and delete the account (More > Delete account) if you want it gone. Leave it on through any resubmission. Choose the code at random, do not reuse one you use elsewhere, and keep it out of the repo and chat.

Text for Google Play (App access) and for App Store Connect (App Review Information, Notes; put the app email and password in the sign-in fields as well). Fill the brackets:

> WagonWise needs sign-in with an email address and password, plus a six-digit code emailed to that address.
>
> 1. Install the app and open it. On the sign-in screen enter **[reviewer email]** and **[app password]**, and tap Sign in.
> 2. The app asks for a six-digit code. Type **[review code]** and tap Continue. _(With the mailbox option instead: open **[webmail address]**, sign in as **[reviewer email]** with the password **[mailbox password]**, read the code that was emailed, type it into the app and tap Continue.)_
> 3. A privacy screen ("Before you start") appears: read it and tap "I understand".
> 4. A short four-screen tour appears: tap Skip (top right), or Next to read it. It shows once per phone and is under More > How it works.
> 5. Allow location when asked (used only while the app is open). The camera and microphone are asked for only if you use proof photos or voice reports, and notifications are optional.
> 6. Routing covers Great Britain only. To try it, search for "Hexham", choose a destination and plan a route. You can also open More > Vehicle profiles to see a sample vehicle, and tap the hazard button to see how a report is made.
> 7. To delete the account: More > Delete account. There is also a page at https://wagon-wise.co.uk/delete-account/.
>
> The account is for review only and holds no real data. If anything fails, contact support@wagon-wise.co.uk.

**Order matters:** the app asks for the privacy screen after sign-in and before the tour.

Checks before you submit: sign in yourself on a clean phone with exactly these steps (the password screens were only ever tested in automated tests, never on a phone), make sure the mailbox receives the code within a minute, and check the instructions again after any change to sign-in.

## Production access form: draft answers (for when the closed test reaches 14 days)

Written 2026-11-06 from what was actually done. The closed-test provider (Testers Community) sent suggested answers; **do not paste them as
written**. They say feedback came from "surveys, direct communication, and focused group discussions" (it came as three written reports),
that engagement "led to significant improvements ... a more user-friendly interface and better navigation" (the changes were six specific
suggestions, listed below), and that you "reached out to professional drivers" (only true if you did: see question 1). Google can check
and a false answer is a worse risk than a plain one. Square brackets are yours to fill or delete.

**Before you apply:** the answers say the walkthrough, Rate and Share rows, sign-out check and plainer wording are in the app. They are
merged to main but reach phones only when the `release` label is put on a PR (over the air to 1.2.1). Do that first so the answers are true
for anyone who installs the app. (Written before password sign-in went live; it is live now, checked 2026-11-22, so the old "do not merge PR 315" warning no longer applies.)

1. **How did you recruit users for your closed test?**

   > We used a paid testing provider (Testers Community) for 25 testers who stayed opted in for 16 days. [If true: We also invited
   > [number] people we know, through our own invitation emails.]

2. **How easy was it to recruit testers?** _[Your choice. If you say Easy, it should be true of the provider; "Neutral" is fine.]_

3. **Describe the engagement you received from testers.**

   > The testers installed the app, used it over the 14 days and sent a written report on what they found: no crashes or bugs, and six
   > suggestions to improve the app. [Add anything your own testers told you.]

4. **Summarise the feedback and how you collected it.**

   > Feedback came as written reports from the testing provider. They found no crashes or bugs. They suggested: improving the store
   > listing text so people can find the app (search keywords); removing em dashes from the text in the app; a short introduction for
   > new users; a Rate button; a Share button; and a confirmation before signing out.

5. **Who is the intended audience?**

   > Professional HGV drivers in the UK, and the small haulage firms that employ them. The app plans routes that fit the vehicle
   > (height, weight, width, length), warns about low bridges and other reported hazards, and shows safe parking, fuel stations and
   > driving hours.

6. **How does the app provide value?**

   > It gives an HGV driver routes that suit their own vehicle instead of a car route, spoken warnings about hazards other drivers have
   > reported, parking and fuel on the route, and a driving-hours timer. A company can also send jobs to its drivers.

7. **Installs expected in the first year?** _[Your estimate. WagonWise is a UK-only product sold to small hauliers, so the lowest range
   that is honest is better than 10k to 100k.]_

8. **What changes did you make based on the closed test?**

   > We made all six changes the testers suggested: a rewritten store listing with the search keywords in the title and descriptions;
   > em dashes removed from the 21 lines drivers see or hear; a four-screen introduction for new users (skippable, and reopened from
   > More); Rate and Share buttons on the More tab; a confirmation before signing out; and plainer wording in places. We also retook all
   > the store screenshots and fixed two display problems we found ourselves (a stray map control and a button whose text wrapped).

9. **How did you decide the app is ready for production?**

   > The closed test ran for 14 days with [25] testers and reported no crashes or bugs. We acted on the testers' suggestions, the
   > automated tests and checks on the app pass, our privacy notice and data safety answers are written, and the reviewer instructions
   > have been tested. [Add a line only if it is true: for example that you or a driver have used it on a real journey.]

10. **What did you do differently this time?** _(This one is asked only if you have applied before; skip if not.)_

**Truth checks before sending:** is the number of testers and days what Play Console shows? Was anything said about "own testers" (question 1)
true? Does your phone, with the `release` label shipped, show the walkthrough and the Rate row (Android only) after a fresh install?

## Data safety (draft)

Encrypted in transit: **yes** (HTTPS everywhere). Users can ask for deletion: **yes** (in the app, and on the web page).

| Data type (Play's names)                                                                                     | Collected      | Purpose                                                       | Shared with others                                                                            | Optional?                 |
| ------------------------------------------------------------------------------------------------------------ | -------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------- |
| Approximate and precise location                                                                             | Yes            | App functionality (routes, hazard and parking warnings, ETAs) | The driver's company, only while on one of its jobs (a company sees position through the app) | Needed for navigation     |
| Phone number, email address, a name or identifier                                                            | Yes            | Account sign-in and management                                | Text/email sent through an SMS and an email provider (see below)                              | Needed to sign in         |
| Files and docs (a tachograph driver card file, only when the driver picks one and sends it, from 2026-11-26) | Yes            | App functionality (the company keeps a copy of the card)      | The company the driver sends it to, named on screen before sending                            |
| Photos (proof-of-delivery)                                                                                   | Yes            | App functionality (proof for the company)                     | The company that set the job                                                                  | Only on jobs that need it |
| Audio: voice                                                                                                 | Yes (see note) | App functionality (spoken hazard reports)                     | The words, as text, go to our server and to an AI service (see below)                         | Optional                  |
| App activity: hazard and congestion reports, parking marks, driving-hours log, walk-round checks, feedback   | Yes            | App functionality                                             | Hazard reports are shown to other drivers with no name                                        | Mostly optional           |
| Device or other IDs (push token)                                                                             | Yes            | Notifications (job and route alerts)                          | Expo's push service                                                                           | Optional                  |
| App activity: app interactions (which screens and fixed choices, anonymous, from 2026-11-17)                 | Yes            | Analytics                                                     | No                                                                                            | Optional (More tab)       |
| Financial info, health, contacts, messages, web browsing                                                     | **No**         |                                                               |                                                                                               |                           |

Notes for each:

- **Audio (checked 2026-10-15).** The app does not store recordings. `use-voice-report-capture.ts` starts the phone's speech
  recognition with language `en-GB` and does **not** ask for on-device recognition (`requiresOnDeviceRecognition` is not set), so
  on Android the phone's own speech service (Google's) may send the audio to Google; whether it does depends on the phone. The
  resulting text is stored with the report and sent to the AI service for parsing into a hazard report.
  **Suggested answer, to confirm against Play Console's wording:** declare "Voice or sound recordings" as collected, purpose
  App functionality, optional, processed ephemerally and not stored by us, and not shared with others (it is handled by the
  phone's own speech service). That is the cautious answer. The alternative is to ask for on-device recognition in the app, which
  keeps the audio on the phone but fails on phones without an offline English model; that is a code change, not made.
- **Service providers.** Google does not count processors acting on your behalf as "sharing", but each still needs naming in the
  privacy notice: ClickSend (SMS codes), Resend (email codes), Expo (push), Anthropic (hazard text parsing), MapTiler (map tiles
  and address search), DigitalOcean (hosting). TomTom and the Met Office receive no personal data (TomTom gets only grid-snapped
  road points and boxes, no driver or route).
- **Retention.** Trip positions are kept up to 30 days (the consent screen says so). Companies choose their own retention for
  job photos (default 12 months).

## Permissions the app asks for

Location while the app is open (fine and coarse; **no background location** is requested, so the background-location
declaration form is not needed), camera (proof photos), microphone and speech recognition (voice reports), notifications.
The app does **not** run a foreground service. Confirm all of this against the real build's permission list.

## Content rating (IARC questionnaire): likely answers

Utility/navigation app. No violence, sexual content, gambling, drugs or bad language from the app itself. Two questions to
answer carefully: **users can share content with each other** (hazard reports, shown without names) and **shares the user's
location with others** (a driver's company sees their position on its jobs). Expected result: suitable for everyone, with the
user-interaction notes shown.

## Other declarations

- Target audience: **18 and over** (professional drivers). Not designed for children.
- Contains ads: **No**. In-app purchases: **No** (the driver app is free; companies are billed separately).
- News app, government app, health app, financial features: **No**.
- App category: **Maps & Navigation** (or Auto & Vehicles).

## Listing text (draft)

Revised 2026-11-04 after the closed testers' ASO report (it scored the first draft 51 out of 100: the title and short description
had no "HGV sat nav", and the description was one block of 1,039 characters). Play indexes the title, short description and full
description, so the words drivers search for ("HGV sat nav") are in all three, used once or twice each and not repeated for the
sake of it. Play's limits: title 30, short description 80, full description 4,000.

**App name (22 of 30 characters):** WagonWise: HGV Sat Nav

(The app's own name on the phone stays WagonWise, from `PRODUCT_NAME` in `apps/driver-app/src/product.js`; only the Play listing
title changes. Changing it needs no new build.)

**Short description (68 of 80 characters):**
HGV sat nav with low bridge warnings, hazard alerts and safe parking

**Full description (2439 of 4,000 characters; sections in capitals and bullets, because Play shows no formatting):**

> WagonWise is an HGV sat nav that plans routes for your lorry, not a car. Save your vehicle's height, width, length and weight once, and get directions that keep clear of low bridges and roads you cannot use, with warnings for hazards ahead.
>
> ROUTES FOR YOUR ACTUAL VEHICLE
>
> - Save your vehicle's dimensions in a profile, and keep a profile for each vehicle you drive.
> - Compare the fastest and shortest routes with distance and time, and a fuel cost estimate if you set your consumption.
> - Choose when you leave and see your arrival time.
> - A faster route is offered when traffic builds. You choose whether to switch or keep going. It never changes your route by itself.
>
> HAZARDS AHEAD
>
> - Low bridges, width and weight restrictions, and hazards reported by other drivers, spoken aloud so you can keep your eyes on the road.
> - Report a hazard or traffic with a tap or by voice. Reports are shared with other drivers without your name.
> - Road and lane closures on motorways and major A roads, and Met Office weather warnings, shown on the map and on your route.
>
> SAFE PARKING AND FUEL
>
> - Lay-bys, services and spots other drivers have marked, with toilets, showers and food shown at a glance.
> - Nearby diesel and petrol prices, cheapest or closest first, each showing when it was last reported.
> - Mark your own places, such as yards and drop-off points, and keep them private or share them with other drivers.
>
> DRIVING HOURS AND BREAKS
>
> - A driving-hours clock and break planning that points you to parking when a break is due. It is a guide only: your tachograph is the legal record.
>
> IF YOU DRIVE FOR A COMPANY
>
> - Accept jobs from your company, follow the stops, and take proof-of-delivery photos.
> - Do your walk-round vehicle checks in the app.
> - Send your tachograph driver card file to your company from the app, when you choose to and your company has switched it on.
> - Your company sees where you are only while you are on one of its jobs.
> - An SOS button tells your company where you are so they can ring you. It does not call the emergency services: use Call 999 for that.
>
> BUILT FOR THE ROAD
>
> - Large buttons and a dark theme for use in the cab.
> - Free for drivers. No adverts.
>
> WagonWise is a planning aid. Always follow road signs and the law. Community reports can only make a route more cautious and never override a sign or restriction you can see.
>
> Questions or feedback? Use Feedback in the app, or email support@wagon-wise.co.uk.

Before pasting, take out anything not live on the day you submit. Everything above is built; these depend on a deploy or an
over-the-air update reaching the testers' phones: road closures, fuel prices and SOS. The accent and cab-noise accuracy of voice is still unproven, so the text does not promise it.
The ASO report asks for 3,000 characters or more; this is shorter on purpose, because adding testimonials or claims the app does
not back up would cost more than the points. Add real detail only if a feature is missing from the list.

Other store-side levers from the report, none needing a build: an in-app rating prompt after a good moment (not built; the More
tab has a Rate WagonWise row), Play's free store listing experiments for the first three screenshots, and a small update every six
to eight weeks.

## Graphics Play needs

| Item                   | Size and rules                                                                                                                                                    |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App icon               | 512 × 512 PNG, up to 1 MB. **Made:** `apps/driver-app/store-assets/play-icon-512.png` (the launcher artwork, white corners filled so it is a full square).        |
| Feature graphic        | 1024 × 500 PNG or JPG, no transparency. **Made (first version):** `apps/driver-app/store-assets/play-feature-graphic-1024x500.png`.                               |
| Phone screenshots      | 2 to 8, at least 320 px on the short side; a 9:16 shape works. Use real screens: route map, hazard warning, parking card, the faster-route card, the trip screen. |
| (Optional) promo video | A YouTube link.                                                                                                                                                   |

## Screenshots to take (in this order)

Play shows the first two or three in search results, so lead with the strongest. Take eight; Play allows up to eight and
needs at least two. Each gets a short headline when framed (suggested wording below).

**How to take them clean**

- Use the **dark theme** for all of them so the set looks like one product (More tab, Appearance), and a real Android phone
  or the emulator at 1080 × 1920 or taller, portrait. The emulator is fine and avoids showing your own location.
- Pick a **plain, recognisable route** in the north-east (for example Hexham to Newcastle). Do not show a home address, a real
  customer, a real company name, a real number plate or another driver's details. Use a test company and a made-up
  registration.
- Phone status bar: full battery, full signal, no other app notifications, time around 09:41.
- Take them from the **latest build**. Re-take any screen that has changed by the day you submit.
- Save as PNG, full size, with names like `01-route.png`. Put the raw files in `apps/driver-app/store-assets/raw/`.

| #   | Screen                               | How to set it up                                                                                                                   | Headline (suggested)                      |
| --- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| 1   | **Trip map**, mid-route              | Start a route; map following the blue line, the next-turn banner and the ETA card showing. This is the hero shot.                  | Navigation made for HGV drivers           |
| 2   | **Route options** before setting off | Plan a route and show Fastest and Shortest side by side with distance and time (and fuel cost if the profile has consumption set). | Routes that fit your vehicle              |
| 3   | **Hazard warning ahead**             | A route passing a reported low bridge or width restriction; the hazard marker and its warning visible on the route.                | Hazards before you reach them             |
| 4   | **Safe parking**                     | The parking card with the seven facilities (green for known, grey for unknown); layby/service area markers on the map.             | Find safe parking                         |
| 5   | **Faster route offered**             | Needs a congestion report on your route and a clear saving: the "Faster route: saves X minutes" card with Switch and Keep.         | A quicker way, when traffic builds        |
| 6   | **Voice hazard report**              | The report button in use ("Listening…" or the spoken confirmation shown).                                                          | Report hazards by voice                   |
| 7   | **Break planning**                   | The break card ("Break needed in 1 h 20 min", parking options) with the driving-hours quick bar on the trip screen.                | Plan breaks into the route                |
| 8   | **A company job**                    | The job screen: stops, next action, and the proof-of-delivery step, for drivers who work for a company.                            | Jobs from your company, with proof photos |

Optional extras if there are slots left or Play asks for more: vehicle profiles (the dimensions form), saved places, and the
weather warning badge.

**Taken and retaken 2026-11-04** (the retake is from `main` after the Keep-button and compass fixes; `apps/driver-app/store-assets/`, how to redo them is in its README): the framed set in `framed/` is nine screens in
this order: home map (with fuel pins), trip, route options, hazards on the route, parking card, faster-route offer, report a hazard,
a company job, and nearby fuel prices (new). Play takes eight, so **leave out `08-job.png`** (the company job); the first three show in search. They are not the
table's eight: break planning and the route-options Fastest/Shortest pair were not shot (the route has one answer, "Fastest &
Shortest"), and the voice screen is the report-a-hazard sheet.

Do **not** use: the sign-in screen, the privacy notice, errors, empty states, or anything that shows a real person.

## Recruiting closed-test testers

- At least 12 people who stay opted in for 14 days in a row; aim for 15 to 20.
- Each needs an Android phone and a Google account, and to accept the invitation link.
- They create an account in the app with an email, a password and the emailed code. Invite codes are no longer needed (the server does not ask for one; checked 2026-11-22).
- Tell them it is a test, what the app collects (the consent screen shows this), and how to leave.
- Google asks how the testing went when you apply for production, so ask testers to actually use it and report problems.
