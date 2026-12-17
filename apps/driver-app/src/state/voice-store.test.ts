import * as SecureStore from 'expo-secure-store';

import { listVoices, setSpeakingVoice } from '../lib/voice-output';
import { useVoiceStore } from './voice-store';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
}));
jest.mock('../lib/voice-output', () => ({
  listVoices: jest.fn(),
  setSpeakingVoice: jest.fn(),
}));

const getItemAsync = jest.mocked(SecureStore.getItemAsync);
const setItemAsync = jest.mocked(SecureStore.setItemAsync);
const list = jest.mocked(listVoices);
const speakWith = jest.mocked(setSpeakingVoice);

const phone = (...ids: string[]) =>
  ids.map((identifier) => ({
    identifier,
    name: identifier,
    language: 'en-GB',
    quality: 'Default',
  }));

beforeEach(() => {
  jest.clearAllMocks();
  useVoiceStore.setState({ savedId: null, voices: [], listed: false });
  list.mockResolvedValue(phone('en-gb-x-gba-network', 'en-gb-x-gbb-local'));
  getItemAsync.mockResolvedValue(null);
});

it('speaks in the best voice that needs no signal until the driver chooses', async () => {
  await useVoiceStore.getState().restore();
  expect(speakWith).toHaveBeenLastCalledWith('en-gb-x-gbb-local');
});

it('restores the driver’s choice', async () => {
  getItemAsync.mockResolvedValue('en-gb-x-gba-network');
  await useVoiceStore.getState().restore();
  expect(speakWith).toHaveBeenLastCalledWith('en-gb-x-gba-network');
});

it('uses the phone’s usual voice when the chosen one has gone', async () => {
  getItemAsync.mockResolvedValue('en-gb-x-old-local');
  await useVoiceStore.getState().restore();
  expect(speakWith).toHaveBeenLastCalledWith(undefined);
});

it('notices a voice removed while the app was away', async () => {
  await useVoiceStore.getState().restore();
  await useVoiceStore.getState().choose('en-gb-x-gbb-local');
  list.mockResolvedValue(phone('en-gb-x-gba-network'));
  await useVoiceStore.getState().refresh();
  expect(speakWith).toHaveBeenLastCalledWith(undefined);
});

it('saves a choice on the phone, and can hand it back to the app', async () => {
  await useVoiceStore.getState().restore();
  await useVoiceStore.getState().choose('en-gb-x-gba-network');
  expect(setItemAsync).toHaveBeenLastCalledWith('wagonwise.voice', 'en-gb-x-gba-network');
  expect(speakWith).toHaveBeenLastCalledWith('en-gb-x-gba-network');

  await useVoiceStore.getState().choose(null);
  expect(setItemAsync).toHaveBeenLastCalledWith('wagonwise.voice', '');
  expect(speakWith).toHaveBeenLastCalledWith('en-gb-x-gbb-local');
});

it('carries on when the phone will not list its voices or give up the choice', async () => {
  getItemAsync.mockRejectedValue(new Error('locked'));
  list.mockRejectedValue(new Error('no engine'));
  await useVoiceStore.getState().restore();
  expect(useVoiceStore.getState()).toMatchObject({ savedId: null, voices: [], listed: true });
});

it('keeps what it knew when the speech engine lists nothing at all', async () => {
  await useVoiceStore.getState().restore();
  list.mockResolvedValue([]);
  await useVoiceStore.getState().refresh();
  expect(useVoiceStore.getState().voices).toHaveLength(2);
});
