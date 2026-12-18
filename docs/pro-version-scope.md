# A paid "Pro" driver app: scope and recommendation (2026-12-18)

**Status:** research and a recommendation for the owner to decide from. **Nothing is built and no code changes with this document.** It was written from the repo (docs and code, checked on `main` at `33ee42fc`) and from web pages read on 2026-12-18. Every outside figure is labelled in "How sure each figure is" at the end; read that before quoting any of them to a firm or a driver.

## In one page

- **The free app already does what competitors charge for.** HGV routing for the vehicle's size and weight, low-bridge and restriction avoidance, hazards, closures, fuel prices, parking, live traffic and a faster-route offer are in the free app today. CoPilot's truck plan is £84.99 a year and Sygic's Europe Truck is £69.99 (both read on the UK App Store, 2026-12-18); TomTom GO Expert's truck plan is about £79.99 a year (search summary only). A Pro tier therefore cannot be "the routing". **It has to be additions.**
- **Never move something free today behind a paywall.** CoPilot's own App Store reviews include a user angry that a caravan profile moved from a one-off purchase to a subscription (one user's account, not verified). A free app with no ads is how WagonWise spreads among drivers and reaches their bosses; breaking that promise costs more than Pro could earn.
- **The cheapest and safest Pro is paid by the firm, not the driver.** Drivers linked to a firm that is not paused get Pro included in the £10 per vehicle. It needs no store payment work and cannot undercut or confuse the fleet price. **How Apple and Google treat a feature unlocked by a firm's payment made elsewhere is unconfirmed on both stores** (section 8); ask them before building. It is also a selling line for the portal.
- **Selling Pro to individual drivers is a separate, expensive project** (in-app purchase on both stores, an entitlements system that does not exist, consumer terms) for small money. Section 7 gives a sum: 1,000 active drivers at 3% paying £5 a month is about £150 a month, the same as one firm with 15 vehicles.
- **Recommendation:** do not build individual Pro now. Run a cheap demand check, sell the fleet product (the mid-February success checkpoint in `progress.md` is the natural time to decide), and if the owner wants Pro, start with "included for firm drivers" plus one or two JavaScript-only additions. Section 9.

## 1. What the product already is and what it charges for

Read from `docs/progress.md`, `docs/phase-3-scope.md`, `docs/sales-playbook.md`, `docs/modules.md` ("Billing", "Payments", "Company account states") and checked against the code.

- **The driver app is free, no ads, on both stores since 8 November 2026.** The Play listing says "In-app purchases: No" (`docs/play-store-listing.md`). The app has **no purchase library** and **no entitlement concept**: a driver's token carries only a driver and a session (the caravan scope found the same, section 4 there; **`docs/caravan-app-scope.md` is a draft in the owner's checkout, not on `main`**, and is cited here for its estimates only).
- **The fleet portal is £10 per vehicle per month**, billed only for vehicles **used** in a month (a job or a walk-round check), with at least 30 days' notice of any change and about three months free for the first firms (`sales-playbook.md`, 2026-12-07). The playbook says plainly: no fixed-price period, no £15 price.
- **Billing is the company's, not the driver's.** Stripe is live (2026-11-25) with a restricted key. Core stays the record: plans, invoices and months are WagonWise's own; Stripe is only the hosted page that stores a card or Direct Debit and the charge (`modules.md`, "Payments"). WagonWise **does not use Stripe's subscription product**. The integration is keyed by company and runs invoices and off-session charges. A consumer subscription would be new work.
- **What links a driver to a firm exists and is reusable.** A driver joins a company (`apps/driver-app/src/app/companies/join.tsx`); a company has an account state (trial, active, overdue, paused); and a paused firm's drivers lose only what links them to that firm while the free app stays untouched, through the `companyAccounts` port given to `jobs` and `hours` (`modules.md`, "Company account states"). That is the mechanism a firm-paid Pro would sit on.
- **The app already behaves differently on iPhone for selling.** `offersOwnFirmTrial` in `apps/driver-app/src/lib/tachograph-send.ts` hides the trial offer and the sign-up link on iPhone, citing Apple's guideline 3.1. The same rule would apply to any Pro call to action.
- **What is built and free (on `main`):** routing for the vehicle's size and weight, hazards and voice reporting, closures, speed limits and a speed box, cameras, parking and fuel (GOV.UK Fuel Finder, with each price's age), live traffic ETA and the faster-route offer (TomTom), weather warnings, saved places, driving hours (clock, break planning, weekly limits), SOS, what3words, jobs, walk-round checks, tachograph file sending and a USB card reader, landscape (1.3.3), Share. **Merged (PR 483, after this doc was drafted):** (clearer turn card, roundabout exit number, lane guidance where OpenStreetMap has lane data, voice ducking, a choice of voice). The PR text says it is untried on iPhone, on music ducking on a real phone and on a Samsung voice list.
- **What is planned or only a spike:** Android Auto (a spike runs on a head unit simulator; locked-phone navigation untested; CarPlay waits on a Mac) in `car-screen-scope.md`; **offline maps are only an idea** (`phase-5-ideas.md`, section E; nothing in the app); a driver's own hours summary and personal compliance dates are on the Phase 4 board (`phase-3-scope.md`, M9).
- **Early numbers.** First 24 hours after the 8 November launch: 293 accounts, 178 chose a vehicle, 95 started a trip, **10 came back on a second day** (`progress.md`). There is no count of active drivers in this repo's docs; the usage page in the portal has it. The success checkpoint is mid-February 2027: "Do drivers come back?" at weeks 4 to 8.
- **A running cost that scales with use.** Map tiles are about 97% of MapTiler calls (`map-usage-scope.md`); TomTom's free allowance ran out early in November and core now emails the owner when it refuses (`history/log.md`, 2026-11-25). Any Pro feature that uses tiles or traffic per driver has a real per-use cost.

## 2. Who would pay, and for what

**The fleet (the firm).** Already pays £10 per vehicle for the portal. A firm would not want to pay again per driver for the driver app: the driver app is the thing that connects to what they already pay for. What a firm would value is anything that makes its drivers use the app more, safer and for longer. So fleet-side "Pro" is a **bundle included in the vehicle price**, not a second charge. Evidence for willingness to pay per driver on top: none. Trimble sells CoPilot truck navigation to fleets per unit (a Trimble fleet page lists $8.00 a month per unit, search summary, US dollars, not checked), and Trucker Path sells to fleets in bulk, but those are navigation vendors with no portal.

**The driver in a firm (employed or agency).** Does not choose the app; the boss or a customer does. Employed drivers will not pay for a company's tool; some agency or self-employed drivers might, but that is a small group whose size is **not known** here.

**The owner-driver (one lorry, own business).** The real individual buyer. Today the owner-driver has two routes: the free app, or the portal at £10 for the one lorry (the For hauliers page has an owner-driver section). So **an individual Pro priced near £10 competes with the portal**, and a Pro well below £10 can pull an owner-driver away from the portal when the portal is the better product. That is the reason for the price guard in section 6.

**Who else pays for navigation today** (competitor evidence, section 3): individual drivers in the app stores, at £70 to £85 a year for truck navigation. Those buyers are paying for routing. WagonWise gives that away, so these buyers are WagonWise's free users, not its Pro buyers.

## 3. What competitors charge for

Read on 2026-12-18. "Page" means the UK App Store listing was read directly; "search" means a search summary only.

- **CoPilot (Trimble)**, UK App Store (page): 1 Month Truck Navigation £8.99 and £9.99, **1 Year Truck Navigation £84.99**, 1 Year Car Navigation £13.99 and £14.49, 1 Year Caravan £25.99 and £29.49, 1 Year ActiveTraffic £9.99, Maps of the World £24.99. **The page lists some products twice at different prices and does not say which is current.** 3.1 stars from 1.7k ratings. Description: PC*MILER routing, low bridges, truck-stop parking insights, lane indicator arrows (RV block).
- **Sygic Truck & Caravan**, UK App Store (page): Truck Europe Monthly £8.99, **Europe Truck £69.99**, Camper Europe £49.99, Caravan Premium + CarPlay £69.99, Real-Time Traffic £12.99 and £9.99, Live Services Europe £12.99, **Speed Cameras £9.99**, Head up display £5.99. 4.4 stars from 5.5k ratings. A 7-day free test of Premium. The page does not say which purchase unlocks what, and **Sygic's own help page on the truck and camper licence returned 404**; a forum post (search) says a lifetime licence gets three years of map updates.
- **TomTom GO Expert (was GO Navigation)**, UK App Store (search summary only, **not read**): 12-month truck £79.99, 1-month truck £24.99; TomTom's UK help says prices changed from 1 June 2026 (new figures not seen).
- **Trucker Path** (search; **US and Canada, so features not price**): Diamond $29.99 a month or $249.99 a year; Gold about $14.99 a month. Diamond: CarPlay, truck routing, parking predictions, **offline maps**, no ads, a trip planner (low bridges, rest recommendations, multiple stops).
- **Not researched:** Garmin dēzl and TomTom hardware prices, Waze and Google Maps (the caravan scope says Google has no confirmed UK vehicle-size routing as of September 2025; not rechecked here), HERE WeGo, UK-specific haulier apps.

**What the competitors gate, as far as the pages show:** the routing itself; real-time traffic and speed cameras as separate add-ons (Sygic, CoPilot); CarPlay (Sygic's caravan product names it; Trucker Path's Diamond); offline maps (Trucker Path's Diamond; the others were not checked on this); a trial of the paid tier (Sygic 7 days, Trucker Path 7 days). **Nothing found gates basic safety warnings.**

## 4. Candidate features

Value (V), build difficulty (D) and how sure I am that people would pay (C) are my own judgement on a three-level scale (high, medium, low). **D is a guess in developer-days where given, never measured.** "Free today" means it exists and stays free (section 5).

**A. Features that would be new and competitors gate**

1. **Offline maps** (rural Northumberland, patchy signal). For: every driver, strongest for rural and for owner-drivers. V high, D high, C medium to high. Not built. Needs a store decision on tiles: bulk or offline use of MapTiler tiles needs checking against its terms (not read), or own tiles (`map-usage-scope.md` calls own tiles the lasting fix). Storage on the phone, updates, and a per-driver tile cost that Pro price must cover. Probably a native change (store build). A route and the address search must also work offline. Estimate several weeks.
2. **Android Auto and CarPlay** (the car screen). For: every driver with a car-screen cab, which for lorries is a minority that is **not known**. V high for those, D high (Android spike runs; privacy promise changes with background location; Play review; CarPlay needs a Mac and App Review), C medium to high (Sygic and Trucker Path both gate it). Native, store builds. **Owner question:** free or Pro (section 10). Drivers asked for it, so gating it risks the "free and good enough to spread" aim; not gating it gives away the strongest paid hook.
3. **Live traffic and speed cameras as upgrades** (what Sygic sells at £9.99 to £12.99 each). **Free today, so they stay free.** Cost watch: traffic is the one feature with a visible per-use bill.

**B. Features that are new and cheap, mostly JavaScript only**

4. **My dates and reminders** (own licence, Driver CPC, medical, tachograph card renewal, ADR, vehicle MOT and tax): notifications stored on the phone, no server data, so probably no new processing for WagonWise (licence and medical dates are personal data, medical is special category: check against `privacy-review.md` before building). For: owner-drivers, agency and self-employed drivers (a firm does this in the portal). V medium, D low (about a week, JavaScript; the notification code exists for jobs and breaks), C medium. Never says "compliant".
5. **My trips, mileage and fuel log** (for the owner-driver's accounts): a list of the driver's own trips with distance and a fuel and receipt note, exported as a spreadsheet. Fits the safety rule only if kept **on the phone**: `AGENTS.md` says location history is kept only during active trips, with short retention. V medium for owner-drivers, D medium (one to two weeks), C medium to low (a spreadsheet is the free alternative).
6. **Multi-stop personal trip planner with arrival times and break stops** for a driver with no firm job (Trucker Path gates multiple stops). V medium, C medium. **Checked in code: Plan route (`plan-route.tsx`) takes one destination and no stops**, so this is a new planner, not a tweak: D medium to high (jobs have stops, but a personal multi-stop route does not exist).
7. **Share my arrival time** (a link for a customer or family). V medium, D medium, C medium; **it changes the privacy promise** (position goes to someone who is not the firm), so it needs the notice, consent wording and store forms. Not a first-version item.
8. **My driving hours, weekly summary and history** (the driver's own view, on the Phase 4 board). The hours clock itself stays free (section 5); this is the "last six weeks at a glance" layer. V medium, D low to medium, C low to medium.
9. **Card reader, own-card storage and 28-day download reminders** (the USB reader exists in 1.3.2, not yet tried on a real card or an iPhone). For: owner-drivers who must download their own card. V medium, D low (the reminder; the reader is built), C low to medium. **It overlaps the portal's tachograph tracker**, so a one-lorry firm that wants this gets the portal at £10.

**C. Already built (PR 483, merged): not good Pro features on their own**

10. **A choice of voice** (PR 483). A nice thing, not something anyone pays for alone; call it goodwill. **Lane guidance, clearer turn card, roundabout exit** (PR 483): these are navigation basics that CoPilot and Sygic include; keep free. Landscape: free.

**D. Not recommended**

11. **Hazmat and ADR tunnel categories, abnormal loads:** the product is "Lite" with no abnormal-load compliance for now (`AGENTS.md`), and the safety function `applies()` must not be loosened or complicated for a sales reason. If ever built, safety cases need the owner's decision, not a price tier.
12. **Per-driver feature limits** (fewer saved vehicles, a cap on saved places) on free: invented scarcity that makes the free app worse.
13. **Ads, or selling location data:** against the product's promise.

**Not a Pro, but a way to earn from the free app** (owner's earlier idea, `phase-5-ideas.md` ask 8): partner links for pre-booked truck parking and a hotel link on the break plan. It earns without charging the driver, needs no store billing work, and is not touched by anything in this document.

## 5. What stays free, and why

- **Everything free today.** Pro only adds. (Grandfathering, in case the owner later wants to move anything, is an owner question in section 10; this document recommends "never".)
- **Safety stays free, always.** `AGENTS.md` sets the rules: restriction-aware routing, community reports that can only make routing more cautious, hazard and closure warnings, low-bridge handling, reroute offers (never switched silently), the speed sign, SOS, and "Nothing on the active-trip screen may require typing". A safety warning behind a paywall means a driver without Pro does not hear about a low bridge. That is not only a bad look; it contradicts the reason the product exists. Hazard reports need many free users: **the network of free reporters is what gives a hazard layer any value.** Closures, parking and fuel (government data) also stay free.
- **Lane guidance: free.** It is a driving-safety aid and a competitor basic; the PR 483 text already treats it so.
- **Driving hours clock and break advice: free.** It is compliance advice rather than a comfort feature. Pro could add history and summaries on top (candidate 8), never the clock itself.
- **What the free app must stay good enough to do** to spread: set up a lorry and plan a good route in under a minute (the first-24-hours drop was the vehicle step, which is why presets were built), navigate by voice, warn about hazards and bridges, find parking and diesel, and connect to a boss's firm. If a free driver can do all that, they tell the next driver and their boss.
- **A Pro prompt must never appear on the active-trip screen or while moving**, and never in a place where a driver can mistake a locked feature for a broken one.

## 6. Pricing and packaging

Set against the £10 per vehicle per month portal price (used vehicles only; 30 days' notice of changes).

**Option A: included for the firm's drivers (recommended first).** Pro for every driver linked to a firm that is not paused (trial, active or overdue, as today's firm-only features work). No change to the £10. Cost to WagonWise: any per-driver running cost of Pro features (tiles for offline maps would be one). It strengthens the portal pitch ("your drivers get Pro") and costs no store fee, because nothing is bought in the app. Risk: a firm may ask "what's Pro?" if the features are weak; so launch it only with something a firm cares about.

**Option B: individual subscription, for owner-drivers and agency drivers.** Below £10 so that a one-lorry owner-driver who also wants the office side is pushed up to the portal, not sideways: roughly **£4.99 to £6.99 a month or £49 to £69 a year** (my suggestion, not a researched price point). That is under CoPilot (£84.99), TomTom (£79.99, search summary) and Sygic (£69.99) because WagonWise Pro is the add-on to a free base, not the whole navigator. Monthly plus yearly, with a 7-day free trial (Sygic and Trucker Path both offer one; Apple's guidelines allow trials through App Store Connect). Note the portal only bills months with a job or a check, so an owner-driver who does not use jobs or checks pays nothing for the portal; make sure Pro's yearly price does not look more expensive than the portal's likely bill for that person.

**Option C: both A and B.** A firm's drivers get it included; individuals buy it. Gives the clearest story but the most work and the most to explain; and if the two lists of features differ by who pays, the messages get muddled. If both, the feature list must be identical.

**Option D: no Pro; earn through partners** (the earlier idea) and keep every driver feature free. The honest baseline to compare against.

**Not recommended:** per-vehicle Pro for drivers of a firm (confuses the fleet price), a lifetime licence (Sygic's reviews say lifetime licences did not hold up; running costs never stop), a different firm price for firms who do not want Pro.

## 7. A revenue sanity check

- **Rule of thumb:** 1,000 active drivers, 3% paying, £5 a month = **£150 a month**, before store fees. After a 15% store fee (Apple Small Business Programme 15% or Google 10% service plus 5% billing, section 8) about £128. That is the same as **one firm with 15 vehicles at £10**.
- **The 1,000 and the 3% are illustrations, not data.** The active-driver count comes from the portal's usage page and is **not in this repo**; on 11 November the first-24-hour numbers were 293 accounts and 10 second-day returns, so the true active count may be well under 1,000. The 3% conversion is a generic assumption. Do not plan on either until the usage page and a demand check say so.
- **The same conclusion the caravan scope reached:** the honest advice there was to put time into selling the existing fleet product first (`docs/caravan-app-scope.md`, section 8, a draft in the owner's checkout, not yet on `main`).
- **Where a Pro earns its keep** is therefore less the subscriptions than how it **supports the portal sale** (a reason for a firm to say yes) and **reduces churn** (a firm whose drivers like the app keeps paying).

## 8. How it would be sold and built

### The firm-paid path (cheap)

- **Entitlement:** core already knows a driver's company and the company's account state. Add a small "driver has Pro" fact, computed from company membership and returned to the app. **Rule to match today's:** overdue is a grace period with nothing switched off, and only a **paused** firm's drivers lose what links them to it (`pausedCompanyName`, `modules.md`), so Pro is lost only when the firm is paused and the free app is untouched. Cutting Pro earlier, at overdue, would be a new rule and is the owner's call.
- **No payment work, but not store-cleared on either platform:** the firm already pays through the portal and Stripe, and nothing is sold in the app. The Apple reading is in the next section. **Google is also unconfirmed**: its Payments policy (read 2026-12-18, `support.google.com/googleplay/android-developer/answer/9858738`, no date shown) requires Play Billing for payment "for access to in-app features", lists "new features not available in the free version" and business software as examples, and forbids leading users to another payment method; its exemptions are physical goods, bill payments, donations and similar, and it **does not mention business-paid or employer-paid apps**. An app that takes no payment, shows no link and unlocks features for drivers of a firm that paid elsewhere is not clearly covered either way. The two Google programme pages it links were not read. A JavaScript gate reads the fact. Estimate **a few days for the gate and the core field**, plus the first Pro feature itself. This is a guess.
- **The App Review account:** `REVIEW_ACCOUNT_EMAIL` and `REVIEW_ACCOUNT_CODE` (`progress.md`) must have Pro, or a reviewer sees locked features.
- **Over the air versus store build:** a gate and JavaScript-only features (candidates 4, 5, 6, 8) can go out over the air to the installed version with the `release` label. Offline maps, CarPlay and Android Auto are native (store builds, a version bump; `main` is at 1.3.4; PR 483 also added a native audio module that only a store build carries).

### The individual path (expensive)

- **What is missing today, all of it:** an entitlement store and a way for the app to ask "is this driver Pro" that survives a reinstall and a new phone ("restore purchases"); a purchase library on both stores (the caravan scope estimates **8 to 12 developer-days for entitlements, RevenueCat and restore**, in a guess with wide error bars); store listings that change "In-app purchases: No"; consumer terms (the terms draft is business to business: `terms-draft.md`), consumer rights wording, privacy forms and labels; a refund path; and receipts in the owner's accounts. **"Stripe is live" does not help here**: the integration is company-keyed and does not use Stripe subscriptions, and on iPhone nothing may be sold outside Apple.
- **Reviewer account:** as above.

### What the store rules say (read on 2026-12-18; see the figure labels)

- **Apple (UK storefront guidelines, read on the page; the page's "last updated 16 October 2026" came from a model summary and is unconfirmed):**
  - **3.1.1:** unlocking features, subscriptions or premium content in the app **must use in-app purchase**. No licence keys or own unlock codes.
  - **Linking out:** apps may not include buttons, external links or calls to action to buy elsewhere, except on the US storefront and where Apple has granted the StoreKit External Purchase Link Entitlement for a particular storefront and platform. **Whether the UK storefront has that entitlement was not found.** Assume it does not.
  - **3.1.3(b), multi-platform services:** an app may let users use features bought elsewhere (a website) **if the same items are also available as in-app purchases**. So "buy on the web, use in the app" is acceptable for individuals only if IAP is also offered.
  - **3.1.3(c), enterprise services:** applies if the app is "only sold directly by you to organisations or groups for their employees"; "consumer, single-user or family sales must use in-app purchase". **Whether a free consumer app whose paid features are sold only to firms counts is not stated and must be confirmed.** The firm-paid path leans on this reading. It is the same shape as today's jobs and checks (visible only to a linked driver), which is live on the App Store, but Pro would make the unlock sit nearer to "premium content" than those do.
  - **On iPhone, sell nothing inside the app.** No Pro call to action for a driver with no firm, no price, no link. Follow `offersOwnFirmTrial`.
  - **Commission:** the Small Business Programme is 15% for a developer under about $1m a year (Apple's developer page, via a search summary; Apple's page also mentions 10% for subscriptions after a year, ambiguous, not relied on).
- **Google Play (the billing choice programme, read on Google's help page and two Google blogs, dated 24 and 25 June 2026):** the UK is a billing-choice market from **30 June 2026**. A developer may offer an alternative billing system inside the app or **external web links**, but **must still offer Google Play Billing alongside**, must report every transaction to Google within 24 hours through its APIs, provide refunds and support, and set up the link preferences in Play Console before linking. Fees: **10% service fee on auto-renewing subscriptions** (and on the first $1m a year for others) and a **5% billing fee only on Play Billing** (none on alternative billing or web links). **The base rule that Play Billing is mandatory for digital features was not on the three pages read.** None of them carves out a business-account app. All dates on those pages are in the past, and later changes were not checked.
  - Consequence: on Android, linking out to Stripe saves roughly 5 percentage points of fee and adds reporting, refunds and a choice screen. For a small product that is **not worth building**; use Play Billing. If Pro is ever sold to individuals, use one library (RevenueCat is what the caravan scope assumed; not evaluated here) for both stores.
- **UK VAT on store sales** and what WagonWise Ltd (not VAT registered per the playbook) owes on them: not checked. Ask the accountant before launch.

## 9. Recommendation and the smallest first version

1. **Do not build individual Pro now.** The money is small (section 7), it needs the most new work (section 8), and there is no evidence yet of who would pay. If the owner wants it, run a **demand check first** (days, not weeks): in the next What's new card or the in-app feedback screen ask drivers which of six candidate features they would pay for and how much; ask the owner-drivers and drivers in the sales conversations the same; record answers in the Sales notebook. Stop-or-go line: set it before asking.
2. **If Pro goes ahead, make it "included with the portal".** Do not charge firms extra. Do not relabel existing firm features (jobs, checks, hours sharing) as Pro; Pro is only new additions.
3. **Smallest first version worth shipping:** a core field and an over-the-air gate (the entitlement for firm drivers), the review account switched on, and **one or two JavaScript-only additions**: candidate 4 (my dates and reminders) and, if wanted, candidate 5 (my trips and mileage log). Both are small, need no hardware, no store billing and no change to free users, and both are useful to the owner-driver the pitch wants. State plainly on the For hauliers page only what the firm gets that is built. **Weak alone, but costs nothing:** the voice choice. Do not call it Pro.
4. **The strong paid hooks need the big builds:** offline maps and the car screen. Neither is built; neither can be in the first version. Decide the car screen as its own go/no-go (`car-screen-scope.md`), and **decide before building whether it is free or Pro** (section 10), because it is the one feature competitors clearly gate and drivers have asked for.
5. **Revisit at the mid-February checkpoint** with the usage page's retention numbers, the demand-check answers and the number of firms that said yes.

## 10. Questions only the owner can answer

1. **Is Pro for firm drivers included in the £10, or priced separately?** (Recommended: included.)
2. **Do you want to sell Pro to individual drivers at all**, given the work and the figure in section 7? If yes, on iPhone it must be in-app purchase only, with no outside link.
3. **Do you want to offer it to individuals on iPhone**, or sell it to individuals on Android and via firms only? (A split is possible; it is also more to explain.)
4. **CarPlay and Android Auto: free or Pro?** The most-asked-for feature and the one competitors gate.
5. **Grandfathering:** is "Pro only adds, never takes away" a firm rule? (Recommended: yes.)
6. **Live traffic and its cost:** TomTom's free allowance ran out early in November. Is it acceptable to keep it free while it is cheap, with the option to review if the bill grows?
7. **Appetite for the cheap demand check** in section 9 before any build, and a stop-or-go line.
8. **Will you ask Apple's App Review and Google Play policy support** (before submission, through their contact routes) whether a free app whose extra features are included for drivers of organisations that pay on the web is allowed (Apple 3.1.3(c); Google's Payments policy), rather than relying on this reading?
9. **Is the time better spent selling the portal to firms** until the February checkpoint? (This document's view is yes; Pro is a supporting piece, not the business.)

## How sure each figure is

- **Read on the page, 2026-12-18:** CoPilot and Sygic UK App Store listings (`apps.apple.com/gb/app/id504677517` and `/id992127700`); Apple's App Review Guidelines, UK page (`developer.apple.com/app-store/review/guidelines/uk/`), apart from the date; Google's Payments policy (`support.google.com/googleplay/android-developer/answer/9858738`, no date shown), Google's billing choice help page (`support.google.com/googleplay/android-developer/answer/17161464`) and the two Google blogs (`blog.google/.../google-play-updates-uk-developers/`, `android-developers.googleblog.com/2026/06/play-expanded-billing.html`).
- **Search summary only, not read:** TomTom's £79.99 and £24.99 (and the 1 June 2026 price change); Trucker Path's prices and Diamond features; Trimble's $8.00 a month per unit; Apple's Small Business Programme 15% (from Apple's developer page as reported); Sygic's lifetime licence with three years of map updates.
- **Not found or not checked:** Sygic's licence-difference page (404); CoPilot and Sygic Google Play prices (404 and empty); whether the UK has Apple's External Purchase Link Entitlement; Google's base Play Billing rule and its standard rate card (images); UK VAT on store sales; a MapTiler terms check for offline tiles; any real count of active drivers.
- **My guesses:** every developer-day estimate, the value and confidence ratings, the price suggestions in section 6, and the 3% and 1,000 in section 7.
