# Reading a tachograph driver card in the app: step 1 (2026-11-26)

Stage 2 of `tachograph-download-scope.md`, started at the owner's request ("use a card reader and have the data in the app"). **Step 1 is
the reading logic and a simulated card, with no reader.** What exists is in `apps/driver-app/src/lib/tachograph-card/`. What does not
exist yet is the USB layer (a native module), so nothing in a shipped build can read a real card, and **nothing has been tried on a
real card or reader**.

## What is built (step 1)

- `apdu.ts`: the commands as bytes (select by name and by file id, read binary, perform hash of file, compute digital signature, get response).
- `card-files.ts`: the first-generation driver card's files, in the order they are read, which are signed, and how each size follows from the
  counters in EF_Application_Identification.
- `download-card.ts`: `downloadDriverCard(reader)` reads the card and builds the download file, with progress, cancel, and plain-word errors.
- `ddd.ts`: the download file's layout, written and read back.
- `reader.ts`: the `CardReader` interface a real reader must satisfy, and `exchange` (follows `61xx` "more data" and `6Cxx` "wrong length", which a
  T=0 reader leaves to us).
- `simulated-card.ts`: a fake driver card behind a reader for building and testing. Everything on it is invented (random bytes of the right
  size, a holder called SIMULATED, fake signatures), so no real person's record is ever used.
- Tests (`tachograph-card.test.ts`, 21): the exact command bytes, the file order, that a signature follows exactly the signed files, that the
  download is the card's bytes unaltered, T=0 behaviour, and each failure (no card, card removed, not a driver card, a missing file, a card that
  will not sign, stopped).

The download is **not read**: no hours, names or dates are pulled out of it. The bytes go through unaltered, then through the existing
"send to my firm" flow. That is deliberate: reading is step 2, and a wrong guess about the format must not reach a driver.

## Where the facts come from (and how sure)

- **The read sequence and the commands:** the open-source Cardpeek tachograph script
  ([L1L1/cardpeek, tachograph.lua](https://github.com/L1L1/cardpeek/blob/master/dot_cardpeek_dir/scripts/tachograph.lua), GPL, read for the
  facts only, none of its code is used). It selects each file by identifier, sends `80 2A 90 00` (perform hash) then reads the file in pieces of
  at most 200 bytes, then sends `00 2A 9E 9A 80` (compute digital signature, 128 bytes back). The tachograph application is selected by name,
  `FF 54 41 43 48 4F`. Which files, in which order, and each one's size rule, are from the same script. Files 0002 and 0005 are read before the
  application is selected; the rest after.
- **The download file layout:** tag of three bytes (the file id, then `00` data or `01` signature for first generation, `02` and `03` for second),
  two bytes of length (big endian), then the bytes. From the open-source parser
  [traconiq/tachoparser](https://github.com/traconiq/tachoparser) (`pkg/scan/card.go`), which reads real files.
- **The list of driver card files and their identifiers:** the EU's interoperability test specification
  ([JRC, v2.3](https://dtc.jrc.ec.europa.eu/iot_doc/Interoperability_Test_Specifications_v2.3.pdf), section 8.2) and the two sources above.
- **The regulation itself** was not available for step 1. It was read on 2026-12-03 (see the last section).

## What a simulation cannot prove

- **A real card and reader.** Whether the real card answers each command as the fake one does, including the status words and when it says
  `61xx`; whether the certificates (`C100`, `C108`) really are read inside the application as Cardpeek does (the EU test document's figure shows a
  vehicle unit reading them before selecting it, so this is the first thing to check); and whether the optional files behave as assumed.
- **The USB layer.** Power draw, which readers work on a phone, and reader behaviour. The native module must speak CCID over Android's USB host
  API, and a reader that works only at the level of the transport (not whole commands) is a risk (`exchange` handles `61xx` and `6Cxx` for that).
- **Timing.** How long a real card takes. The activity file alone is read in about 70 pieces, and the whole download in about 165 commands (a 24 KB file).
- **Newer cards.** Both sets of records are read since 2026-12-03 (last section), but only against a simulation written from the same text.
- **That the signatures are valid.** Nothing here checks them.

## For the day a reader and card arrive (checklist)

1. Read the card with a free app that already works (for example [TachoAssist](https://tachoassist.com/card-reader/) or Tacho Card Reader on the
   Play Store) and keep the `.ddd`. It is the reference.
2. Compare it with what our logic expects: the same files, in the same order, with the same sizes, a signature after each signed one. A small
   script over `parseDdd` does it.
3. If the card or reader returns something different at any step, the commands log (`card.log` on the simulator, the same on a real reader)
   shows where to look.
4. Only then build the screen and the native module, and try the real reader.

## Readers

Not tested by us. Other apps say a phone with USB host (OTG) and a CCID-compliant smart-card reader are needed, and that the cable or adapter
must carry data, not only charge. The ACS ACR39U is named as tested by TachoAssist; Driver Card Reader Pro names ACS, Omnikey, Gemalto and
others. A "generic EMV smartcard reader" is also listed. Check the current store listings before buying: they change.

A genuine test driver card is not something I know a source for; a real driver card (your own) is the practical one. It holds personal data
(a name, a card number and a record of working time), so use only a card whose holder has agreed.

## Next

- Step 1 (this): reading logic, simulator, tests. Done.
- Step 1b (built, then **removed from the app 2026-11-29**): a test-only screen, More, "Read my card (test)" (`app/read-card.tsx`; the reading logic `hooks/use-card-read.ts` and `lib/tachograph-card/scenarios.ts` stay, with the simulated card, for the tests and for the real reader). The app now shows nothing about a pretend card; a screen for the real reader comes with the reader (`tachograph-usb-reader`, which keeps its own copy of the screen and needs this removal merged in).
  The driver picks a pretend card (a good one, one that answers in pieces, an older one, no card, pulled out part way, the wrong kind, one that will
  not sign, one missing a file), watches the read with progress, and sees either the summary (parts, sizes, how many signed) or the plain-word error.
  It was offered only in development and in `preview` builds (`eas.json` set `EXPO_PUBLIC_CARD_SIMULATOR`; `lib/card-simulator.ts`), never in a store
  build; both are gone. Nothing is sent anywhere. **Still to do:** end in the same
  send-to-my-firm confirmation as a picked file, once the file-sending screen (PR 449) is merged.
- Step 2 (built 2026-11-26, branch `tachograph-usb-reader`, **not yet tried on a real reader**): the real USB reader, for a `preview` build.
  - **Native, thin** (`modules/usb-card-reader`, Kotlin, Android only, compiled against the real SDK): lists USB devices, asks the driver's
    permission, opens a reader (USB class 0x0B), moves raw bytes over its two bulk endpoints, says when it is unplugged. No card knowledge.
  - **In TypeScript, tested** (`lib/tachograph-card/ccid.ts`, `usb-reader.ts`): the standard USB card-reader messages (power on, send a block,
    power off, slot status, parameters), the reader's class descriptor (what level it works at, which protocols), "still working" answers, stray
    messages, pieces of a long answer, and an empty slot or pulled card. It runs the same download as the simulator. `FakeCcidReader` plays a
    reader in tests (whole commands or transport level, small packets, time extensions, no card, silent), written from the same specification as
    the code, so it finds our mistakes and not a misreading of the standard or one maker's quirks.
  - **Refused, not guessed:** a transport-level reader that chooses T=1 (block framing is not written) and a reader that works one character at a time.
  - **The screen** (More, "Read my card (test)", a switch between "Real reader" and "Pretend card") reads a real card, keeps the file in memory,
    and offers **"Upload to {company}'s portal"** for each company that has switched on card files (the same notice and confirm as the picked-file
    screen, then the same send), with "Save or share the file instead" (the share sheet; nothing is sent by the app) and "Delete the saved copy".
    **Where it is:** a new **Hours** tab (Driving hours, each company's download status, "Read my card (test)" in test builds, "Send a card file"),
    no longer More.
    It also keeps a **log** of what the reader and card said (device numbers, the descriptor bytes, status words, sizes; never what is on the card)
    with "Share the log". Without it a first run on a real reader would tell us nothing.
  - **New packages:** `expo-sharing`, `expo-file-system` and the module, so this needs a new native build; the store 1.3.1 build does not have
    them. All JavaScript that uses them checks for them first. The Android manifest says USB host is optional so Play still shows the app to
    phones without it. Do not merge before the 1.3.1 store build unless that is wanted: the build would carry an untested native module.
  - **Trial order:** the owner's phone and a reader first; a training card if one can be had; a real card only with the holder's clear OK, not while
    they need it to drive. Compare the saved `.ddd` with one from a free app (checklist above), and send the log if anything fails.
  - **Order on the day, safest first:** the reader with no card in it (expect "No card in the reader"; the log shows permission, the descriptor and
    the slot status), then an old expired chip card (expect a plain-words error; it tests power-on and the protocol), then the real card.
  - **Installing:** an internal build is signed with a different key from the store app, so uninstall the store app first and sign in again.
  - **Over-the-air fixes to this build** (test builds only; drivers are on `production`): from this branch, in `apps/driver-app`,
    `eas update --channel preview --environment preview --platform android --message "..."`. Only while the native code is unchanged
    since the build (`modules/`, `package.json`, `app.config.ts`' Android settings). Last sent 2026-12-03 (newer cards).
  - **Power on:** the reader is asked to pick the voltage; if it cannot, each voltage it supports is tried, lowest first.
- Step 3: showing what is in the file (the period it covers first; days of activity only after it matches a real download), labelled as
  from the card file and not the legal record.

## 2026-12-03: a real screen, both platforms wanted

The owner wants this released, on Android and iPhone. The screen is **Read my driver card** (no pretend card, no test wording), shown
on the Hours tab when the build has the reader module; the notes above about a test screen, the pretend-card switch and
`EXPO_PUBLIC_CARD_SIMULATOR` are history. Needed before a store release: ~~second-generation reading~~ (below), an iPhone reader
part, and one real card compared with another tool's file.

## 2026-12-03: newer (second-generation) cards

**Sources, read from the official text:** Regulation (EU) 2016/799 Annex 1C
([full act](http://publications.europa.eu/resource/cellar/708241d6-22d2-11e6-86d0-01aa75ed71a1.0006.03/DOC_1); Appendix 7 also
[here](https://www.gibraltarlaws.gov.gi/legislations/commission-implementing-regulation-eu-2016799-annex-ic-appendix-7-8507)) and the
[2021/1228 amendment](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32021R1228) (the newest, "version 2", files).
The curve identifiers in `certificate.ts` are from RFC 5480 and RFC 5639 as remembered, not checked against those texts.

- **Which cards:** after the top two files the app asks for the second-generation application (`FF 53 4D 52 44 54`). A clear "no
  such thing" means an older card; any other refusal stops the read. Both sets go in one file (second-generation records tagged `02`,
  signatures `03`).
- **How it signs:** the card's signing certificate (`C101`) names its curve, which sets the hash and the signature length
  (`certificate.ts`). An unknown curve stops the read.
- **File sizes** are not computed: each file is read until the card refuses to give more. The driving records are also checked
  against the length the card's own counters give, so a short read cannot pass.
- **Writing to the card:** after everything has been read, today's date is written to `Card_Download` in each application, as the
  download protocol requires of any download tool. Step 1 did not do this. A failed read writes nothing; a refused write still gives
  the file and tells the driver. **Owner's decision (2026-12-03): always write it**, knowing that a driver with no company keeps the
  file on the phone, yet the card then shows a download, which an employer reading the card could take to mean theirs is not due.
- **Left out of the second set:** the card's mutual-authentication certificate (`C100`), the `Card_Download` file's own bytes and the
  vehicle unit configuration file (`0540`, restricted). Check these against another tool's file from the same card.
- **Not proved:** no real card has been read. The simulated card was written from the same reading of the text as the code.
- **To check on the real card, not yet known either way:** the server reads driving days from the first-generation records and uses
  the second-generation ones only when the first are absent (`card-activity.ts`). The two are separate on the card, and no wording was
  found saying whether newer tachographs keep both complete. Compare the `0504` records tagged `00` and `02` in the real card's file:
  if `02` has days or driving that `00` lacks, the portal is missing them (for files from other tools too) and the server needs fixing.
- **Comparing with another tool:** each download writes its own date to the card, so the `050E` bytes will differ between the two
  files. That is expected.

## 2026-12-03: iPhone

iOS drives a standard USB card reader itself (CryptoTokenKit), so there is no USB or reader protocol on this side:
`modules/usb-card-reader/ios` passes card commands and answers through, `lib/tachograph-card/ios-reader.ts` adapts it, and
`phone-reader.ts` picks whichever reader the build has. The download code is the same. **It compiles** (EAS iOS simulator build
`a72b5ccd`, 2026-12-03); it has not run on a phone, and a simulator build says nothing about signing.

- **Permission:** `com.apple.security.smartcard` is asked for (`app.config.ts`) but **the signed app does not have it**. Signing check
  2026-12-03 (EAS `1dc1a0d3`, App Store build 7 of 1.3.1, not uploaded to Apple): the build finished, but the entitlements in the
  signed app do not include it and the provisioning profile does not list it. So the line does not block a build and does nothing.
  Apple's page for `TKSmartCardSlotManager` says it is required; its page for the entitlement lists macOS only, and developers'
  reports for iPhone differ. **Unknown until a phone:** whether iOS lists the reader without it. If it does not, the log says which:
  "no smart-card slot manager" or "lists no reader". Remove the line once a phone shows it is not needed.
- **Which iPhones:** iOS 16.4 or later (the app's minimum) with USB-C, reportedly iPhone 15 onwards. Not tried. The owner's reader
  has not been tried on an iPhone. A phone that cannot use it still shows the button, and says no reader was found.
- **Test builds:** only App Store iPhone builds have been made so far. A phone test needs either that iPhone registered for internal
  builds (an Apple sign-in) or TestFlight, which needs the new version number.
- **Release:** version 1.3.2 (new native code), on both stores. The owner asked for the release on 2026-12-03, before any iPhone or
  real-card test: do both on the Play internal-testing and TestFlight builds, before promoting or sending for review. If the iPhone
  cannot see the reader, hide the button on iPhone rather than ship one that cannot work.
