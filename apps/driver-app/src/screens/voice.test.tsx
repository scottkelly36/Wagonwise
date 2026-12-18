import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import VoiceScreen from '../app/voice';
import { say } from '../lib/voice-output';
import { useMeasureUnitsStore } from '../state/measure-units-store';
import { useVoiceStore } from '../state/voice-store';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View };
});
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn().mockResolvedValue(null),
  setItemAsync: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../lib/voice-output', () => ({
  say: jest.fn(),
  setSpeakingVoice: jest.fn(),
  listVoices: jest.fn(() =>
    Promise.resolve(
      ['en-gb-x-gba-network', 'en-gb-x-gbb-local'].map((identifier) => ({
        identifier,
        name: identifier,
        language: 'en-GB',
        quality: 'Default',
      })),
    ),
  ),
}));

jest.setTimeout(30_000);

beforeEach(() => {
  jest.clearAllMocks();
  useVoiceStore.setState({ savedId: null, voices: [], listed: false });
  useMeasureUnitsStore.setState({ distance: 'miles' });
});

afterEach(() => jest.restoreAllMocks());

it('lists the British voices with the app’s own choice selected', async () => {
  await render(<VoiceScreen />);

  expect(await screen.findByText('British voice 2')).toBeOnTheScreen();
  expect(screen.getByText('Uses British voice 1')).toBeOnTheScreen();
  expect(screen.getByText('Needs signal')).toBeOnTheScreen();
  expect(screen.getByTestId('voice-automatic')).toBeSelected();
});

it('plays a sample in the voice on that row, cutting off anything being said', async () => {
  await render(<VoiceScreen />);
  await fireEvent.press(await screen.findByTestId('voice-sample-en-gb-x-gba-network'));

  expect(say).toHaveBeenCalledWith('In 300 yards, at the roundabout, take the second exit.', {
    interrupt: true,
    voice: 'en-gb-x-gba-network',
  });
  expect(screen.getByTestId('voice-automatic')).toBeSelected();
});

it('chooses a voice', async () => {
  await render(<VoiceScreen />);
  await fireEvent.press(await screen.findByTestId('voice-en-gb-x-gba-network'));

  expect(useVoiceStore.getState().savedId).toBe('en-gb-x-gba-network');
  expect(screen.getByTestId('voice-en-gb-x-gba-network')).toBeSelected();
});

it('says when the chosen voice is no longer on the phone', async () => {
  useVoiceStore.setState({ savedId: 'gone' });
  await render(<VoiceScreen />);
  expect(await screen.findByTestId('voice-missing')).toBeOnTheScreen();
});

it('tells only an iPhone driver how to download a better voice', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  await render(<VoiceScreen />);
  expect(await screen.findByTestId('voice-ios-download')).toBeOnTheScreen();
});

it('warns an Android driver about first downloads, not about iPhone settings', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  await render(<VoiceScreen />);
  expect(await screen.findByTestId('voice-android-download')).toBeOnTheScreen();
  expect(screen.queryByTestId('voice-ios-download')).not.toBeOnTheScreen();
});
