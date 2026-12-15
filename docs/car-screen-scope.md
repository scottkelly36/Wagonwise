# Android Auto and Apple CarPlay: scope

Scoped 2026-11-08, extended the same day with a feature-by-feature audit and a plan for testing. Drivers have asked for it, so the owner moved
it up the list (it was an idea in `phase-5-ideas.md`, section E). **Not built for real:** the Android spikes (background tracking and a car screen) ran on a throwaway branch, results in "Spike 1" and "Spike 2" below; nothing is in `main`. What was read is named below, and
what was not read or could not be confirmed is said so.

## What it is

Both systems put an app on the cab's screen. **Neither shows the phone app's screens.** Each has its own fixed layouts (templates), a map area the
app draws into, and strict limits on what a driver may touch while moving. So this is a second, much smaller interface over the same trip, not a
setting in the existing app. Nothing on it may need typing (`AGENTS.md`), and a route is never switched silently.

## What each platform requires

**Android Auto** ([navigation apps](https://developer.android.com/training/cars/apps/navigation), [quality requirements](https://developer.android.com/docs/quality-guidelines/car-app-quality)).
Nothing has to be requested from Google first, but the app is reviewed on Google Play against these:

- Declares the `NAVIGATION` category and the navigation templates (`NavigationTemplate`, `MapWithContentTemplate`).
- `NF-1` turn-by-turn directions; `NF-2` only map content on the map surface, with text directions, lane guidance and arrival time in the
  template's own parts (speed limit and road obstructions **may** be drawn in the map's safe area); `NF-3` a navigation notification for
  each turn; `NF-4` next-turn information sent to the car's instrument cluster; `NF-5` stay silent when another navigation app is guiding;
  **`NF-6` handle navigation requests from other apps** (so "navigate to..." from Google Assistant works); **`NF-7` a "test drive" mode
  that simulates driving**, which Google's reviewers use; `NF-9` if the car has a cluster display, map tiles only.
- `AC-1` any task in five screens or fewer; `DR-1` buttons answer in two seconds; `DR-2` and `DR-3` launch and load in ten seconds;
  `VC-1` Google Assistant voice commands; `DD-1` the navigation audio channel only for navigation instructions; `SA-1` no animation;
  `IU-1` no images except lane or junction guidance and pictures that help a driving decision; `EP-2` restore the previous state when
  relaunched; `VI-1` if the driver must use the phone, say to do it only when parked; `MR-1` and `TH-1` light and dark map and theme.
- List and row limits, and what a template may hold, were **not read**.

**Apple CarPlay** ([requesting entitlements](https://developer.apple.com/documentation/carplay/requesting-carplay-entitlements.md),
[CPMapTemplate](https://developer.apple.com/documentation/carplay/cpmaptemplate.md),
[the simulator](https://developer.apple.com/documentation/carplay/using-the-carplay-simulator.md)):

- The entitlement `com.apple.developer.carplay-maps` must be **requested from Apple and granted** (criteria and timing unpublished; forum reports say
  navigation is hard to get). After it: a CarPlay capability on the App ID, a new provisioning profile, an entitlements file, and extra App Store review.
- The map template is an overlay on a **base view the app draws its map into**; CarPlay does not take touches on that view. The overlay
  has a navigation bar of up to two buttons each side, map buttons, trip previews with route choices, a navigation session with
  maneuvers and travel estimates, and navigation alerts. Only one overlay template shows at a time.
- The template stack's depth limit, list limits and the navigation-specific App Store rules are in Apple's CarPlay App Programming Guide,
  a very large PDF that could **not be read** here.

## Drawing our map on a car screen

- **Android:** MapLibre publishes an [Android Auto sample](https://github.com/maplibre/MapLibre-Android-Auto-Sample) (MIT, 29 stars, no
  releases). It renders a MapLibre `MapView` off-screen in texture mode and copies each frame to the car's surface through the Car App
  Library's surface callback. The sample itself calls this "not very efficient". It shows the map only: no navigation, no templates.
  **So a MapLibre map on Android Auto is possible; how smooth it is at navigation speed is not known.**
- **iOS:** nothing found about MapLibre on CarPlay. The map is a UIKit view in a window CarPlay provides, so it is plausible, but it is **unconfirmed**.
- **Libraries:** `@bradford-tech/expo-carplay` is an Expo module with a config plugin (Expo SDK 55 or later, which we are past; iOS only).
  It has the map template, trip previews, navigation sessions and search, but draws the map with **Apple's MapKit**, not MapLibre, and
  lists, alerts, points of interest and the cluster are "not yet implemented". `@g4rb4g3/react-native-carplay` covers both platforms but says Expo
  SDK 53 and has no Expo config plugin; the original `react-native-carplay` says "No Expo support due to Scenes". **Neither covers our needs
  as it stands**; expect small native modules of our own for the car side, written against each platform's API.

## What changes in the app itself (not just new screens)

1. **The app must work with the phone screen off.** Today location runs only while the app is on screen (`expo-location` foreground
   permission and `watchPositionAsync` in `use-live-location.ts`, with the screen kept awake on the trip screen). A car screen is used with the phone
   locked in a pocket or on a mount, so navigation needs **background location** (Android foreground service; iOS location background mode)
   and the JavaScript to start without any phone screen. This is the biggest technical risk and the part to prove first.
   **Proved on Android, 2026-11-08 (see "Spike 1" below): it works with a foreground service, but only event-driven code keeps running; timers stop.**
2. **It touches the privacy promise.** The notice and the sales text say a driver's position is shared with a firm only on one of its jobs **and the app
   is open**. Background operation changes that. It also needs Google Play's background-location declaration and Apple's background-mode
   disclosure, an update to `privacy-review.md`, the data-safety form and the privacy labels, and a wording change in the app's consent screen. Do not ship before that.
3. **A test-drive mode** (`NF-7`). The app has none (no simulated driving was found). It will also make every other test easier.
4. **Navigation requests from other apps and Assistant** (`NF-6`, `VC-1`): a navigation intent handler. On CarPlay, "go to..." by voice is Siri's, which a third-party map does not get by default (not confirmed).
5. **One source of truth for the trip.** The car side must read the same route, next turn, time and distance left and alerts as the phone,
   not rebuild them. Today that state lives in JavaScript (Zustand and hooks).
6. **Voice and sound:** spoken directions must use each platform's navigation audio channel and lower other audio. Android's rule `DD-1` says that
   channel is for navigation instructions only, so whether a hazard or camera warning counts is **to be checked with Google**; Apple's
   simulator cannot test audio behaviour.
7. **Speed and response:** a button answers in two seconds and the car app starts in ten (`DR-1` to `DR-3`), including a cold start from the car.

## Every feature, on the car screen

The rule used: a feature goes onto the car screen if a driver needs it **while driving or at a stop**, and if the platform's templates can hold it
safely. Typing, photos, forms and settings stay on the phone, by design: both platforms restrict them, and our own rule is that
nothing on the trip screen needs typing while moving.

**Goes onto both, as it is today**

- The route and the map: our map, drawn into the car's surface (see above), in light and dark.
- Turn banner and spoken directions; time, distance and arrival; the speed limit sign (drawn in the map's safe area on Android, `NF-2`).
- Hazard, closure, camera and traffic markers on the map; the "on the route and ahead" rule stays in the app's logic, not duplicated.
- Hazard warnings ahead, camera warnings and "is it still there?": an in-context alert with two buttons (Android `Alert`, CarPlay navigation alert).
- The faster-route offer: the same two buttons, **Switch** and **Keep current route**; never switched silently.
- A reroute because of a hazard: an alert, then the route preview.
- Route options before setting off (fastest and shortest, and the vehicle profile in use): trip previews with route choices on CarPlay, a route list with a map on Android.
- Nearby safe parking and nearby fuel with prices and their age, with drive times and "Take me there": a place list with the map on both.
- The next job stop, and the job's stops in order, with "Start navigating": a list on both.
- Break and driving-hours advice ("break due in 20 minutes, parking ahead"): an alert with a **Show parking** button.
- Weather warnings on the route: a short alert.
- Recent and saved places as a list of destinations to start navigating to.

**Goes on, with a design decision first**

- **Reporting a hazard or traffic by voice, or one tap.** Today it is hands-free voice. On the car screen the microphone and speech recognition
  are the platforms' to decide; a one-tap action with a short list needs checking against each platform's distraction rules. Not confirmed on either.
- **SOS.** It is hold-to-send on the phone, to avoid pressing it by accident, and a template button is a tap. Options: leave it on the phone
  and show where it is; or a two-step confirm on the car screen. It is a safety feature and the wording must never suggest it replaces calling 999 (`AGENTS.md`). **Owner's decision.**
- **Choosing the vehicle profile** before a route (height, width, weight decide the route): allowed only when parked, and the profile in use must be shown on the route preview.
- **Search** ("Where to?", including what3words): the platforms' search screens only take typing when parked. Voice by Assistant covers the rest. what3words typed on a car screen is awkward and probably phone-only.
- **Accepting or rejecting a job:** probably phone only at first, because it changes what a driver is told to do while moving.

**Stays on the phone, by design**

- Walk-round checks, and proof-of-delivery photos (camera; not while driving). The car screen can say "a check is due: do it on your phone when you are parked" (`VI-1`).
- Sign-in, consent, the walkthrough, feedback, joining a company, the update banner, and everything about the account.
- Editing vehicle profiles and saved places, marking a place, suggesting a safe parking spot, the shift clock's settings, sharing settings.
- If the driver is not signed in or has not consented, the car screen shows one message, "Open WagonWise on your phone", and nothing else.

## Testing and emulation

**Android Auto: the Desktop Head Unit, which runs on Windows** ([guide](https://developer.android.com/training/cars/testing/dhu)).

- **Here already:** the Android SDK, `adb`, the emulator and a Pixel 6 virtual device. **Missing:** the DHU itself (SDK Manager, package "Android Auto
  Desktop Head Unit Emulator", installed in `extras/google/auto/`) and the command-line tools. The Pixel 6 device uses an image **without** the Play Store
  (`PlayStore.enabled=false`), so Android Auto cannot be installed on it; the Play Store image is on disk but unused, so a new virtual device
  is needed. The guide describes testing with a real phone; an emulator with the Play Store is common practice but is not described on that page.
- **Connecting:** developer mode on the phone, the Android Auto app (signed in to Google Play, updated), then "Start head unit server" and
  `adb forward tcp:5277 tcp:5277`, then `desktop-head-unit.exe`; or USB accessory mode (`--usb`), which on Windows may need a WinUSB driver.
- **What it can do:** touch and rotary input; day and night; set location, speed, fuel and gear by command; `restrict all` to act as if driving;
  video focus, audio focus and navigation focus; a simulated instrument cluster and a cluster display; the microphone with recorded
  voice commands such as "navigate to home"; screenshots; and **scripts** (`./desktop-head-unit < script.txt`), so a repeatable check can run in a pipeline.
- **What it cannot show:** a real car's audio, microphone, screen quality, or a head unit's quirks. Google's checklist is meant to be run on the DHU.

**CarPlay: Apple's simulator, which needs a Mac** ([guide](https://developer.apple.com/documentation/carplay/using-the-carplay-simulator.md)).

- Xcode on a Mac: run the app in the iOS simulator, then **I/O, External Displays, CarPlay**. The window is 800 x 480 at 2x. For navigation apps,
  `defaults write com.apple.iphonesimulator CarPlayExtraOptions -bool YES` allows the sizes Apple recommends testing: 748 x 456, 768 x 1024
  portrait, 800 x 480 and 1920 x 720 at 3x.
- **There is no way to run it on this Windows machine.** Options: borrow or buy a Mac; rent a cloud Mac by the hour or day; or **EAS Simulator**
  (Expo's cloud iOS simulator, driven from here). The check on 2026-11-08 says it is **not enabled on this account** (a waiting list at
  `expo.dev/services/simulators`), and whether its screen can show the CarPlay window is **unknown**.
- Apple says the simulator will not show the app **without the entitlement**. Community posts say a simulator-only build with the entitlement key added works;
  that is unofficial and unconfirmed on current Xcode, and it would not work on a phone or a head unit, so it is for the spike only.
- Apple says not to rely on the simulator alone: it cannot test a **locked iPhone** (the normal way CarPlay is used), **Siri**, or **audio behaviour**.
  Apple recommends a real car or an aftermarket head unit, ideally wireless CarPlay so Xcode can debug it. That needs the entitlement, a real iPhone and a Mac.

**For our own checks, whichever platform:** the test-drive mode (`NF-7`) is also the way to test without driving: a recorded route played
back at a speed, with hazards, a faster route and a break coming up, so alerts, previews and background behaviour can be seen on the DHU or the simulator.

## Spike 1: background tracking on Android (done 2026-11-08)

**Question:** can the app keep getting positions, and keep running its JavaScript, with the phone's screen off?
**How:** a throwaway test screen (branch `spike-android-auto`, local, never for main) on the Play Store emulator. It fed the emulator a moving GPS
position (about 19 m a second along the A69) while the app moved through four states, and counted what arrived. The two ways were today's
(`watchPositionAsync`, foreground only) and background tracking (`startLocationUpdatesAsync` with a task, behind a foreground service, with the
background-location permission). Each position and a two-second heartbeat timer were logged.

- **Today's approach, foreground only:** in front, 13 positions and 7 heartbeats; on the home screen, **0 and 0**; screen off, **0 and 0**. **Nothing
  runs once the app leaves the screen, JavaScript included.** A car screen with the phone in a pocket would get nothing.
- **Background tracking with a foreground service:** in front 15 positions; on the home screen 14; **screen off 21** (in 20 seconds); screen on with the app
  behind 8. **Positions keep arriving in every state, and the JavaScript that handles them runs.**
- **But the heartbeat timer did not tick in the background** (7, then 0, 0, 1). The task's JavaScript runs when a position arrives; `setInterval` and
  `setTimeout` do not run while the app is behind. So **anything in the app that is driven by a timer pauses** (polling the server for hazards or traffic on
  a timer, a timed ETA refresh, the hours clock, sending the position to the company on an interval). Anything driven by a position update keeps working
  (turn announcements, the next turn, arrival). A car-screen design has to be event-driven, or use a headless task service for timed work.
- **Not tested:** spoken directions with the screen off (the phone's text-to-speech, and the navigation audio channel), network calls from the background,
  how long it survives (Android's battery limits on a real phone, and each maker's own), and iOS (its background location mode and a CarPlay scene).
- **What it needs:** the permissions `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE` and `FOREGROUND_SERVICE_LOCATION` (the `expo-location` plugin's
  `isAndroidBackgroundLocationEnabled` and `isAndroidForegroundServiceEnabled`), `expo-task-manager`, an ongoing notification while tracking, and Google
  Play's background-location declaration. The installed app has none of these today (checked in its manifest).
- Google's location service also asks the driver to turn on **Location Accuracy** the first time (a dialog); the app should expect and explain it.

## Spike 2: the car screen on Android (code written 2026-11-13 to 15, first run and recorded 2026-12-15)

**What was built** (throwaway, local branch `spike-android-auto`, never for main; a native Expo module `apps/driver-app/modules/car-bridge`, written in November
and not recorded until now): a car service `WagonWiseCarService` (Car App Library 1.4.0, the `NAVIGATION` category, declared in the module's own manifest, so no config
plugin); `NavScreen`, one `NavigationTemplate` (turn banner from `RoutingInfo`, time and distance from `TravelEstimate`, a **Test drive** button, and a message when
there is no trip); `MapSurfaceRenderer` (a `VirtualDisplay` on the car's surface with a MapLibre `MapView` in texture mode inside a `Presentation`, the camera following
the trip, tilted 45 degrees, capped at 30 frames a second); `TestDrive` (a simulated drive at 19 m/s along the A69, Google's `NF-7` in miniature); `CarTripState` (one
in-process copy of the trip, route and hazards) and `CarBridgeModule` (JavaScript calls `setTrip`, `clearTrip`, `setRoute`, `setHazards`, `setStyleUrl`, `isCarConnected`).

**Run on** a real phone (Oppo CPH2025, Android 13, Android Auto 17.9) against the Desktop Head Unit 2.0 (surface 800 x 400 at 160 dpi), over Wi-Fi debugging.

- **Can Expo carry it: yes.** The module's manifest merges into the app's, the service registers, and the app appears in the car's app list. No config plugin needed.
- **MapLibre on the car surface: works.** It draws the same MapTiler streets style as the phone once the app's JavaScript has set the style (`setStyleUrl`); until then the
  car side, which starts without any JavaScript, falls back to MapLibre's demo world map (seen). So the style must be stored natively in a real build. Over the minute
  watched the logged rate was 29.4 to 29.8 frames a second (the cap is 30) with the simulated drive and JavaScript trip updates running. The render time the listener reports read
  0.0, so it says nothing.
- **Trip state from JavaScript to the car: works end to end.** `setTrip` once a second from the phone app produced the banner "3848 m, Turn right onto the A1", the
  estimate "11 min, 12:52, 8.0 mi" and the map and route line moving. The template is replaced at most once a second in code, because the host limits refreshes.
- **Vehicle arrow, hazards and the route from the app: work (2026-12-15, spike 2b).** The app's JavaScript calls `setRoute` (the line to draw) and `setHazards` (the pins it
  already shows); the car draws them as MapLibre symbol layers in the phone's look (white-edged rounded square, red or amber, "!"; a blue arrow always pointing up, the camera
  turned to the heading, zoom 16, 45 degrees tilt, the position held low as on the phone) and the car never plans or queries. Seen: the pin on the route line ahead of the arrow,
  readable at 800 x 400. Two things found: MapLibre sizes an image by the bitmap's own density, so a bitmap made on the phone came out about a quarter of the size until its
  density was set to 160; and Metro run in CI mode does not watch files, so an edited screen is not served until it is restarted. Distances show in yards under about half a mile
  and in miles after (UK signs). Closure, camera, parking and fuel pins would be more symbol layers in the same way.
- **Locked phone: works (2026-12-15, spike 2c, a few minutes only).** Fake GPS fed through Android's own location system (test providers, one fix a second along the
  route, 19 m/s) reached the app through `expo-location`'s background task (a foreground service); that JavaScript worked out the trip and sent it to the car. With the lock
  screen up and the phone's screen black (`isKeyguardShowing=true`), about 100 consecutive fixes arrived with no gap over 3 seconds, and the car banner, estimate, arrow and
  route kept moving at 28 to 30 frames a second. Caveats: the car link keeps Android awake (a `CarService` wake lock and a bright-screen lock from Android Auto's virtual
  display), which a real drive would also have; the fixes were fake, so real GPS with the phone in a pocket, battery savers and a long run are untested; Oppo blocked
  `adb` permission grants, so location "all the time" and the mock-location app were set by hand; the simulator's Wi-Fi link died when the screen first went off over a
  temporary `adb tcpip` link, so use Android's Wireless debugging (it reconnects without pairing once trusted).
- **Hazard-ahead alert with two buttons: works (2026-12-15, spike 2d).** The phone's JavaScript decides when a hazard is within 800 m ahead on the route (in the real app, the
  existing voice-warning rule) and calls `showAlert`; the car shows a library `Alert` through `AppManager.showAlert`: the title ("Low bridge ahead"), "640 yd · 4.0 m. Is it
  still there?", a countdown bar (12 seconds), and the buttons **Still there** and **Not there**. The turn banner moves aside to the top right and the estimate card is hidden
  while it shows (the host lays it out). A press, or the timeout, comes back to JavaScript as an `onAlertAction` event (`confirm`, `deny`, `timeout`), seen working; the
  press was a click on the simulator's screen. Not built: the faster-route offer (the same two buttons), spoken warnings, and sending the answer to the hazard service.
- **Faster-route offer: works (2026-12-15, spike 2e).** The same alert with the phone's own wording and buttons: "Faster route: saves 6 minutes", "20 minutes instead of 26
  minutes, counting traffic.", **Switch** and **Keep current route**, a 60-second countdown (the phone's card also waits a minute). **Switch** came back to JavaScript as
  `confirm` and the car's estimate dropped by the saving; nothing changes without a press. Found: the car **cuts the second line** ("counting traffic" became "co..."), so
  the wording must be short enough, and the alert's buttons sit lower than in the hazard alert. Not done: actually changing the route (in the real app the phone's existing
  logic does that and sends the new line with `setRoute`).
- **Speed limit sign and GPS speed box: the limit sign works (2026-12-15, spike 2f); two variants unseen.** Drawn by the car side (`SpeedOverlay`) in the map's safe area at the bottom right,
  clear of the turn banner, the estimate card, the alerts and the map buttons (it stayed visible with the faster-route alert up), in the phone's look: a red-ringed number, the white
  disc with a black diagonal for the national limit, and a "43 mph GPS" box beside it, a number only with no warning colour (the phone's rule); nothing is drawn for a limit the
  phone does not know. The phone's JavaScript sends it with `setSpeed`; sizes scale with the car's dpi. **Seen:** the ring with "40" and the box at 43 mph, on the simulator at
  800 x 400. **Not seen:** the national-limit disc and the no-sign case (the link to the phone failed before the run that would show them; code is in place).
- **Cold start from the car: passes, with a large margin (2026-12-15, spike 3, one run).** A release build (the bundled JavaScript, the real way an install runs; debug-signed, not
  shrunk) with the app fully closed. The simulator connected and Android Auto opened the app on its own (it resumes the last navigation app), starting its process **for the car
  service, with no phone screen** (no activity started). The car service starts the app's React Native host itself (`ReactHost.start()`; needs a `compileOnly` dependency on
  `react-android`, and the app entry must load the car code first and on its own, because with nothing rendered the screens' code never runs). Timeline, from the process
  starting: **+175 ms** car session created and the host started, **+296 ms** map style read from phone storage, **+336 ms** React context ready, **+455 ms** JavaScript running (style
  set, car map loaded at +460), **+1,458 ms** first trip from JavaScript, **+1,482 ms** the car showing it. About **1.5 seconds** against Google's ten (`DR-2`, `DR-3`). The right
  map showed straight away because the style is now kept in phone storage (set once by JavaScript, read by the car side). **Caveats:** one run, one mid-range phone (Oppo CPH2025,
  Android 13); the app had been run before, so the code was in the file cache (the first launch after a phone restart or an app update will be slower: not measured); the spike's
  JavaScript is small, while the real app also has to read its stored trip and routes, so the headless path should load only what the car needs, not the screens; the trip itself
  was fake. Not tested: the app process dying **during** a trip with the car connected.
- **Not tested:** real GPS and real driving, hours-long runs and battery savers, with the app in the background (Spike 1 says only event-driven code keeps running); the car's own
  **Test drive** button (not clicked); a real head unit or a larger screen (1280 x 720 and up; sizes need scaling by the surface's dpi); long runs, a low-end phone, heat;
  closure, camera, parking and fuel markers, the national-limit and no-sign variants of the speed sign; voice, the navigation audio channel, the instrument-cluster data (`NF-4`), turn notifications (`NF-3`), requests from
  Assistant (`NF-6`); Google Play review. Whether Android Auto's "Unknown sources" developer switch was on was not checked (a sideloaded app needs it).
- **Must change before it ships:** `HostValidator.ALLOW_ALL_HOSTS_VALIDATOR` (the spike lets any host bind) becomes Google's certificate allowlist; the spike app id is
  `com.wagonwise.driverapp.spike`, so the real change goes into the shipped app; the trip must be fed from the app's own route and location events, not a test button.
- **Read:** **go with changes** (the owner decides). Nothing here is a stop. The unproven part is the same as Spike 1's: real navigation with the phone locked, and the privacy
  change that comes with background location.

**Testing notes (2026-12-15).** Android Auto **cannot be installed on the Play Store emulator image** (`Pixel_6_Play`, Android 17) or on the Fire/LineageOS tablet
(Play says "isn't compatible with your device anymore"): use a real phone. The simulator `desktop-head-unit.exe` **must run in its own console window**: with its input
redirected or closed it quits the moment it connects. The phone's **head unit server takes one connection**: stop and start it before every run, and run `adb forward tcp:5277
tcp:5277` right after. On the Oppo phone the USB link reset every few seconds (a "what to do with the device" pop-up) and the connection died, so use `adb tcpip 5555` and `adb connect <phone ip>:5555`, then unplug.
The dev client needs Metro (`CI=1 npx expo start --dev-client`) and `adb reverse tcp:8081 tcp:8081`; build the APK for the phone's chip (`reactNativeArchitectures=arm64-v8a`).

## Go or no-go: Android Auto (written 2026-12-15, after both spikes; the owner decides)

**My read: go on Android Auto, staged (the owner said go on 2026-12-15; the cold-start check below has passed). CarPlay stays after it.** Nothing the spikes found is a stop. What is proven is
the hard, uncertain part; what is left is mostly ordinary build work plus Google's review, which is the one outside party that can say no.

**Proven on a real phone and the simulator (2026-11-08 to 2026-12-15, all on a throwaway branch):**

- Expo can carry a car service (a native module and its own manifest; no config plugin). The phone's JavaScript can feed the car the route, trip, hazards, speed and alerts.
- The map (MapLibre, our MapTiler style) draws on the car screen at about 30 frames a second, with the lorry arrow, hazards on the route and the phone's look.
- Navigation keeps going with the phone locked: about 100 fixes in a row with no gap over 3 seconds, through the app's background location and the car (fake GPS, a few minutes).
- The turn banner, estimate, "hazard ahead" alert, "faster route" offer (**Switch** and **Keep current route**) and the speed limit sign all work, with answers coming back to the phone's code.

**Not proven, and what each could cost (biggest first):**

1. **Cold start from the car: checked 2026-12-15 (spike 3) and passed.** The car service started the app's JavaScript with no screen and showed a trip about 1.5 seconds after the process
   started (Google allows ten). What is left of it: a slower first launch after a restart or update, the real app's stored state and routes loading in that headless path, and the app
   being killed mid-trip with the car connected.
2. **Google's review.** Open questions: whether a hazard or camera warning may use the navigation audio channel (`DD-1`), the allowlist of Google's hosts in place of the spike's allow-all, the turn
   notifications (`NF-3`), the instrument cluster (`NF-4`) and requests from Assistant (`NF-6`). A rejection means changes and a resubmission, not the end, but it sets the date.
3. **Real driving.** Fake GPS for minutes is not a real cab: hours, a phone in a pocket, battery savers (Oppo and others), heat, a real head unit and larger screens. Needs the pilot driver or a
   real drive in the lorry; the spike has none of this.
4. **Privacy.** Background location changes "shared only while the app is open". The notice, the consent wording, Google's background-location declaration and the data-safety form go out **with**
   the release (Order, step 5). Not a technical risk, but a release blocker.
5. **Effort to keep one source of truth.** The car must show what the phone decides (route, next turn, alerts), not its own copy; the spike did this by hand with made-up data. Real hazards, closures, cameras,
   parking, fuel and the real route are the bulk of the building.

**Rough size, a guess and not measured:** foundations (the module in the real app, the cold start, the real route and location feed, test-drive mode `NF-7`, the host allowlist, the style stored natively,
the privacy changes) one to two weeks; the features on the car screen (real hazards and alerts, offers, speed, closures and cameras, parking and fuel, `NF-3`, `NF-4`, `NF-6`) two to three; Google's review
and test tracks a week or two more, mostly waiting. No server change is expected and no new running cost was found: it runs on the phone and uses the same routing and map allowance.
Android Auto needs nothing from Google first (the only fee found is the Play account already held). Each release then carries a native build on both stores.

**What would turn this into a no:** the real app's headless start proves much slower than the spike's (the cold-start check passed on the spike); Google refuses hazard warnings on the navigation channel and the rest is not worth shipping; or the owner
judges the time better spent on getting a first paying firm (running costs were the owner's concern in December 2026). This is a feature drivers asked for; it is not itself revenue, and it does not help
iPhone drivers, which is why CarPlay is a separate, later decision (needs the Mac).

**Next step (the owner said go on 2026-12-15, and the cold-start check has passed):** build the foundations in the real app (not the spike branch): a small headless entry that loads only what the car needs, the module and manifest, the stored map style, the real route and location feed, test-drive mode, the host allowlist. Then the privacy and store changes, then the features.
**What to say outside:** still "planned, not available yet". Do not say it works with a particular car, or that it is available, until it is released.

## Order

0. **Ask Apple for the navigation entitlement** (draft below). **Done: the owner submitted the request on 2026-11-08**, with the six navigation screenshots
   from `store-assets/raw` (Android captures: there are none from an iPhone yet). Apple gives no timescale; nothing to do until it answers. If it asks for
   more, or says no, the answer goes here. **Granted 2026-11-11** (an email from Apple Developer Relations: "The CarPlay app entitlement has been assigned to your Apple
   Developer Program account"; after a follow-up, case 23398599, answered with CPManeuver mock-ups). The email does not name the category: check the entitlement the portal
   shows is **Navigation** (`com.apple.developer.carplay-maps`). **The owner's steps, in the developer account:** Identifiers, the App ID `com.wagonwise.driverapp`, enable the CarPlay
   capability, Save, then create a new provisioning profile (with EAS Build, let it regenerate the profile, or run `eas credentials`). Apple points to the CarPlay Developer
   Guide, the guidelines and the WWDC26 session "Rev up your CarPlay app": **none of these has been read here yet**, and the navigation-specific App Store rules
   (the CarPlay App Programming Guide) should be read before building. **What this unblocks:** step 4. **What it does not:** a Mac for the simulator is still needed, there is
   no CarPlay code, and a native build and App Review are still ahead.
1. **Set up Android testing.** **Done 2026-11-08** (owner's go-ahead): the Android command-line tools (checked against Google's published SHA-256) and the Desktop
   Head Unit 2.0 are installed in the SDK, and a Play Store virtual device, `Pixel_6_Play`, exists (it has Android Auto and the Play Store on it already). Still
   to do by hand on it: Android Auto's terms and developer mode, which only the owner can accept (see below).
2. **A spike on Android Auto, on a throwaway branch.** Answers, in this order: ~~can the app keep navigating with the phone screen off~~ **(yes, with a foreground
   service; timers stop: Spike 1)**; ~~can the MapLibre map be drawn on the car surface at navigation speed~~ **(yes, about 30 frames a second on a phone and the simulator: Spike 2)**;
   ~~how the trip state reaches the car service~~ **(JavaScript calls a native module: Spike 2)**; ~~can Expo carry it~~ **(yes: Spike 2)**. **Mostly done 2026-12-15: go with changes;**
   what is left is real navigation with the screen off, and the effort, once the owner has decided. A custom build, not over the air.
3. **Build Android Auto** if the spike says go: test-drive mode, navigation intents, templates for the features above, Play review.
4. **CarPlay** once Apple has granted the entitlement **and a Mac is available**: the same features through CarPlay's templates. **Both this and Android Auto are deferred
   (owner, 2026-11-11) until the toll and low emission zone work is finished.**
5. Privacy notice, consent wording and store forms for background location go out **with** step 3, not after.

Both are native changes: `version` goes up and a Play build and an App Store build are needed. They should share one build with the other native
items waiting in `progress.md` (R8 shrinking, edge-to-edge, portrait lock; version 1.3.0).

## What to tell firms and drivers

"Planned, asked for, not available yet." No date until the spike is done. Do not say it works with a particular car or head unit, or that every feature will be on the car screen: some, like checks and photos, deliberately stay on the phone.

## To ask Apple (owner submits; WagonWise Ltd's developer account)

The form is behind Apple sign-in and was not read, so this is what it is likely to ask for, not its fields:

- **Team ID** `5FW3CVS33S`; **app** WagonWise; **bundle ID** `com.wagonwise.driverapp`;
  App Store page `https://apps.apple.com/gb/app/wagonwise-hgv-navigation/id6827935469`.
- **Category:** Navigation (`com.apple.developer.carplay-maps`).
- **What the app does, in a few lines:** turn-by-turn navigation for heavy goods vehicles in Great Britain. Routes are planned for the vehicle's
  real height, width, length and weight and avoid low bridges and weight and width limits; drivers' hazard reports and spoken warnings;
  safe lorry parking; jobs from the driver's company.
- **What the CarPlay screen would show:** the map, the next turn, distance and time left, short hazard alerts, nearby parking and fuel, and the next job stop. No typing; the
  driver starts a trip from recent places or their job.
- **Why CarPlay:** HGV drivers use a phone on a mount today; it is a common request from drivers.
- Say plainly that **it is a navigation app with its own routing engine**, not a map viewer or a point-of-interest finder (Apple's forum
  replies say those do not need the navigation entitlement, which is not what this is).

## Decisions for the owner

1. ~~Submit the Apple request.~~ Done 2026-11-08; waiting for Apple.
2. **Go-ahead to download the Android testing tools** (the DHU, command-line tools, a Play Store virtual device image), and which to use: your Android phone over USB, or a virtual device (needs a Google sign-in for the Play Store).
3. **A Mac** for CarPlay: borrow, buy or rent. Needed before the CarPlay build is testable. Add to the waiting list for EAS Simulator meanwhile?
4. **The first version of the car screen:** the "goes onto both" list above, with voice hazard reporting, SOS, profile choice and job acceptance decided separately. Agreed?
5. **Background location:** agree that the spike tests it, and that the privacy notice, consent screen and store forms are updated with the release, not after.
6. **Go or no-go on Android Auto** (2026-12-15): **the owner said go on 2026-12-15** (staged; the cold-start check passed, see "Go or no-go" above). Open: whether it comes before or after the sales work.
