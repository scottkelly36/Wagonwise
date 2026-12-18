import type { ExpoConfig } from 'expo/config';
import { withAndroidManifest, type ConfigPlugin } from 'expo/config-plugins';

import { PRODUCT_NAME } from './src/product';

// Dynamic config (not app.json) specifically so the native app name can be driven by
// the same PRODUCT_NAME constant the in-app UI uses (AGENTS.md: one config constant).
const config: ExpoConfig = {
  name: PRODUCT_NAME,
  slug: 'wagonwise-driver-app',
  // Store-build version, bumped by hand on each `eas build` (README: "Versions and updates").
  // OTA updates can't change it — it's baked into the binary.
  // Raise this to 1.3.5 before the next store build: `modules/audio-focus` (Android ducking) is native code that 1.3.4 phones
  // do not have, and the update runtime follows `version`.
  version: '1.3.4',
  // Follows the phone: a driver whose phone sits in a cradle on its side (the usual case on a wide dashboard) gets the app on its
  // side too. Was locked to portrait until 1.3.2; the lock is in the native manifest, so this needs a new store build (1.3.3).
  orientation: 'default',
  icon: './assets/images/icon.png',
  scheme: 'wagonwise',
  userInterfaceStyle: 'automatic',
  owner: 'scottkelly36',
  // EAS Update (OTA): JS-only changes push straight to installed builds without a new
  // native build/reinstall — added 2026-09-25 so the post-weekend bug-fix pass doesn't have
  // to go through EAS Build's slow free-tier queue for every fix. Free-tier MAU limits
  // (1,000/month) comfortably cover Phase 1's test group.
  // "appVersion" (back from "fingerprint" as of 2026-10-02): fingerprint hashes node_modules
  // file paths, and pnpm shortens those paths differently on Windows than on EAS's Linux
  // builders (path-length limits) — same dependencies, different hash, so `eas update` run from
  // this Windows machine kept computing a runtime version that didn't match the build EAS had
  // just produced, silently dropping every update. `appVersion` ties compatibility to the
  // `version` string above instead, which is identical everywhere `eas` runs. Trade-off: bump
  // `version` by hand on any native change (new/upgraded native package, `plugins`, SDK upgrade),
  // same as the table in README.md already says to do.
  updates: {
    url: 'https://u.expo.dev/5b6314ae-4cb1-4b28-aa7c-fad17e503c14',
  },
  runtimeVersion: {
    policy: 'appVersion',
  },
  extra: {
    eas: {
      // M5.10: the EAS project this app builds under (`eas init --account scottkelly36`).
      // Needed for real Expo push tokens (M6.6's `obtainPushToken`) and for EAS builds/updates.
      projectId: '5b6314ae-4cb1-4b28-aa7c-fad17e503c14',
    },
  },
  ios: {
    bundleIdentifier: 'com.wagonwise.driverapp',
    supportsTablet: false,
    // The app only uses the encryption built into iOS (HTTPS), which is exempt, so each TestFlight build is not held up
    // asking the export-compliance question.
    config: { usesNonExemptEncryption: false },
    // The plug-in tachograph card reader: Apple's documentation says an app needs this to be given the smart-card reader slots
    // (docs/tachograph-card-reader.md; not yet tried on a phone).
    entitlements: { 'com.apple.security.smartcard': true },
  },
  android: {
    package: 'com.wagonwise.driverapp',
    // Firebase, which Android needs for push notifications (docs/push-notification-test.md; added in 1.3.0, before which Android
    // phones never got a push token). The file is an EAS "file" environment variable, GOOGLE_SERVICES_JSON, so it is not in the
    // repository; a local development build without it still runs, just without Android push.
    ...(process.env.GOOGLE_SERVICES_JSON === undefined
      ? {}
      : { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }),
    adaptiveIcon: {
      backgroundColor: '#111A27',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
  },
  plugins: [
    'expo-router',
    'expo-font',
    'expo-secure-store',
    'expo-sqlite',
    [
      'expo-image-picker',
      {
        cameraPermission: 'WagonWise uses the camera to take proof-of-delivery photos.',
        // Photos only, so no video. Not `false`: that makes this plugin strip RECORD_AUDIO from the
        // Android manifest, even though expo-speech-recognition below needs it, and with no
        // permission in the manifest Android never shows the prompt, so voice reports fail as
        // "no microphone access" (found 2026-10-06, broke voice in 1.1.0 and 1.2.0).
        microphonePermission: 'WagonWise uses the microphone to hear your spoken hazard reports.',
      },
    ],
    '@maplibre/maplibre-react-native',
    '@react-native-community/datetimepicker',
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'WagonWise uses your location to plan routes and warn you about hazards ahead. If you accept a job from a company, it also shares your position with that company while the job is on the road.',
      },
    ],
    [
      'expo-splash-screen',
      {
        backgroundColor: '#208AEF',
        image: './assets/images/splash-icon.png',
        imageWidth: 76,
      },
    ],
    'expo-notifications',
    // R8 shrinking for the release build (Google Play's quality warning on 1.2.1, to fix by February 2027). Smaller app; maps and voice
    // must be tried on a real phone from the internal testing track before promoting, in case shrinking removed something they need.
    [
      'expo-build-properties',
      {
        android: {
          enableProguardInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
        },
        // Apple asks for the iOS 27 SDK from April 2027 (ITMS-90725), and an app built with it only starts on iOS 27 if it
        // uses the scene life cycle, which SDK 57 turns on here. Goes with the pinned Xcode 27 image in eas.json: remove
        // neither alone. Not needed from SDK 58.
        ios: { enableSceneSupport: true },
      },
    ],
    [
      'expo-speech-recognition',
      {
        microphonePermission: 'WagonWise uses the microphone to hear your spoken hazard reports.',
        speechRecognitionPermission:
          'WagonWise uses speech recognition to turn what you say into a hazard report.',
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
};

/**
 * Not locked to portrait any more (`orientation` above), so the app no longer asks for a portrait screen. Google Play treated that
 * as required hardware and hid the app from tablets, Chromebooks and Android XR (it refused to send 1.3.0 for review over it, 22 Nov
 * 2026). Saying the portrait screen is optional too stops a plugin or a library putting the requirement back.
 */
const withOptionalPortraitScreen: ConfigPlugin = (cfg) =>
  withAndroidManifest(cfg, (mod) => {
    const manifest = mod.modResults.manifest;
    const name = 'android.hardware.screen.portrait';
    const others = (manifest['uses-feature'] ?? []).filter((f) => f.$['android:name'] !== name);
    manifest['uses-feature'] = [
      ...others,
      { $: { 'android:name': name, 'android:required': 'false' } },
    ];
    return mod;
  });

/**
 * The USB card reader needs a phone that can act as a USB host. Saying so as optional keeps Google Play showing the app to phones
 * without it (the card reader is one small part of the app), where a required feature would hide the app from them.
 */
const withOptionalUsbHost: ConfigPlugin = (cfg) =>
  withAndroidManifest(cfg, (mod) => {
    const manifest = mod.modResults.manifest;
    const name = 'android.hardware.usb.host';
    const others = (manifest['uses-feature'] ?? []).filter((f) => f.$['android:name'] !== name);
    manifest['uses-feature'] = [
      ...others,
      { $: { 'android:name': name, 'android:required': 'false' } },
    ];
    return mod;
  });

export default withOptionalUsbHost(withOptionalPortraitScreen(config));
