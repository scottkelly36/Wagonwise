import { Platform } from 'react-native';

import { duckOthers, restoreOthers } from './audio-focus';

const mockNative = { duckOthers: jest.fn(() => true), restoreOthers: jest.fn() };
const mockModule: { value: { duckOthers: () => boolean; restoreOthers: () => void } | null } = {
  value: mockNative,
};
const mockSetCategory = jest.fn();
const mockSetActive = jest.fn();

jest.mock('expo', () => ({ requireOptionalNativeModule: () => mockModule.value }));
jest.mock('expo-speech-recognition', () => ({
  ExpoSpeechRecognitionModule: {
    setCategoryIOS: (options: unknown) => mockSetCategory(options),
    setAudioSessionActiveIOS: (value: boolean, options: unknown) => mockSetActive(value, options),
  },
}));

const originalOs = Platform.OS;

beforeEach(() => {
  mockModule.value = mockNative;
  jest.clearAllMocks();
});
afterEach(() => {
  Platform.OS = originalOs;
});

describe('on Android', () => {
  beforeEach(() => {
    Platform.OS = 'android';
  });

  it('asks the system to turn others down, then lets go', () => {
    duckOthers();
    expect(restoreOthers()).toBe(true);

    expect(mockNative.duckOthers).toHaveBeenCalledTimes(1);
    expect(mockNative.restoreOthers).toHaveBeenCalledTimes(1);
  });

  it('does nothing in a build without the module, which is every phone on 1.3.4', () => {
    mockModule.value = null;
    expect(() => duckOthers()).not.toThrow();
    expect(restoreOthers()).toBe(true);
  });

  it('does not let a failed lookup stop a spoken line', () => {
    mockModule.value = {
      duckOthers: () => {
        throw new Error('module not linked');
      },
      restoreOthers: () => undefined,
    };
    expect(() => duckOthers()).not.toThrow();
  });
});

describe('on an iPhone', () => {
  beforeEach(() => {
    Platform.OS = 'ios';
  });

  it('sets the session up to duck others before speaking', () => {
    duckOthers();

    expect(mockSetCategory).toHaveBeenCalledWith({
      category: 'playback',
      categoryOptions: ['duckOthers', 'interruptSpokenAudioAndMixWithOthers'],
      mode: 'voicePrompt',
    });
    expect(mockSetActive).toHaveBeenCalledWith(true, { notifyOthersOnDeactivation: false });
  });

  it('gives the session up and tells the others, so they come back', () => {
    expect(restoreOthers()).toBe(true);
    expect(mockSetActive).toHaveBeenCalledWith(false, { notifyOthersOnDeactivation: true });
  });

  it('reports a refusal rather than throwing', () => {
    mockSetActive.mockImplementationOnce(() => {
      throw new Error('session is busy');
    });
    expect(restoreOthers()).toBe(false);
  });
});
