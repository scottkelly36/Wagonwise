import { requireOptionalNativeModule } from 'expo';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import { Platform } from 'react-native';

/**
 * Turning the driver's music or radio down while the app speaks, and back up afterwards. Only `voice-output.ts` calls this.
 *
 * **iPhone:** the app's audio session is set up the way Apple describes for sat-navs (playback, voice prompts, duck other
 * audio, pause spoken audio such as podcasts) and made inactive afterwards, which is what hands the sound back. The calls
 * come from the speech recognition library, which builds already on phones have.
 *
 * **Android:** the speech library asks for no audio focus at all, so our own small module (`modules/audio-focus`) does. A
 * build without it (any store build up to 1.3.4) does nothing here, as before, so this is safe in an over-the-air update.
 */

export interface AudioFocusNative {
  duckOthers(): boolean;
  restoreOthers(): void;
}

function androidModule(): AudioFocusNative | null {
  return requireOptionalNativeModule<AudioFocusNative>('AudioFocus');
}

export function duckOthers(): void {
  try {
    if (Platform.OS === 'ios') {
      ExpoSpeechRecognitionModule.setCategoryIOS({
        category: 'playback',
        categoryOptions: ['duckOthers', 'interruptSpokenAudioAndMixWithOthers'],
        mode: 'voicePrompt',
      });
      ExpoSpeechRecognitionModule.setAudioSessionActiveIOS(true, {
        notifyOthersOnDeactivation: false,
      });
    } else if (Platform.OS === 'android') {
      androidModule()?.duckOthers();
    }
  } catch {
    // Speaking matters more than the music's volume: never let this stop a warning.
  }
}

/** False when the phone would not hand the sound back yet (iOS refuses while audio is still draining), so try again. */
export function restoreOthers(): boolean {
  try {
    if (Platform.OS === 'ios') {
      ExpoSpeechRecognitionModule.setAudioSessionActiveIOS(false, {
        notifyOthersOnDeactivation: true,
      });
    } else if (Platform.OS === 'android') {
      androidModule()?.restoreOthers();
    }
    return true;
  } catch {
    return false;
  }
}
