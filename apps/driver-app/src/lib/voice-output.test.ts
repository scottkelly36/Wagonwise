import {
  isSpeaking,
  resetVoiceOutput,
  say,
  setSpeakingVoice,
  stopSpeaking,
  watchListening,
} from './voice-output';

interface SpeakOptions {
  onDone?: () => void;
  onStopped?: () => void;
  onError?: () => void;
  language?: string;
  voice?: string;
}

const mockSpoken: { text: string; options: SpeakOptions }[] = [];
const mockBusy = { value: false };
const mockDuck = jest.fn();
const mockRestore = jest.fn(() => true);
const mockRecognition: Record<string, () => void> = {};

jest.mock('expo-speech', () => ({
  speak: (text: string, options: SpeakOptions) => mockSpoken.push({ text, options }),
  stop: jest.fn(() => Promise.resolve()),
  isSpeakingAsync: jest.fn(() => Promise.resolve(mockBusy.value)),
}));
jest.mock('expo-speech-recognition', () => ({
  ExpoSpeechRecognitionModule: {
    addListener: (event: string, listener: () => void) => {
      mockRecognition[event] = listener;
    },
  },
}));
jest.mock('./audio-focus', () => ({
  duckOthers: () => mockDuck(),
  restoreOthers: () => mockRestore(),
}));

const finish = (index: number, how: 'onDone' | 'onStopped' | 'onError' = 'onDone') =>
  mockSpoken[index]?.options[how]?.();

beforeEach(() => {
  jest.useFakeTimers();
  resetVoiceOutput();
  mockSpoken.length = 0;
  mockBusy.value = false;
  mockDuck.mockClear();
  mockRestore.mockClear();
  mockRestore.mockReturnValue(true);
});

afterEach(() => jest.useRealTimers());

it('turns other audio down before speaking and back up when the line ends', () => {
  const onDone = jest.fn();
  say('Turn left.', { onDone });

  expect(mockDuck).toHaveBeenCalledTimes(1);
  expect(mockSpoken[0]?.text).toBe('Turn left.');
  expect(mockRestore).not.toHaveBeenCalled();

  finish(0);
  expect(mockRestore).toHaveBeenCalledTimes(1);
  expect(onDone).toHaveBeenCalledTimes(1);
});

it('keeps it down across lines in a row, and hands it back after the last', () => {
  say('One.');
  say('Two.');
  finish(0);
  expect(mockRestore).not.toHaveBeenCalled();

  finish(1);
  expect(mockDuck).toHaveBeenCalledTimes(1);
  expect(mockRestore).toHaveBeenCalledTimes(1);
});

it('hands it back when a line fails', () => {
  const onError = jest.fn();
  say('One.', { onError });
  finish(0, 'onError');

  expect(mockRestore).toHaveBeenCalledTimes(1);
  expect(onError).toHaveBeenCalled();
});

it('does not raise the music between a line and the one that cuts it off', async () => {
  say('In half a mile, turn left.');
  say('Turn left.', { interrupt: true });
  await jest.advanceTimersByTimeAsync(0);

  // The cut-off line reports that it stopped.
  finish(0, 'onStopped');
  expect(mockDuck).toHaveBeenCalledTimes(1);
  expect(mockRestore).not.toHaveBeenCalled();

  finish(1);
  expect(mockRestore).toHaveBeenCalledTimes(1);
});

it('hands it back when told to stop talking', async () => {
  say('One.');
  await stopSpeaking();
  expect(mockRestore).toHaveBeenCalledTimes(1);
});

it('gives up on a line that never reports finishing, but not while the phone is still speaking', async () => {
  say('One.');
  mockBusy.value = true;
  await jest.advanceTimersByTimeAsync(6_000);
  expect(mockRestore).not.toHaveBeenCalled();

  mockBusy.value = false;
  await jest.advanceTimersByTimeAsync(6_000);
  expect(mockRestore).toHaveBeenCalledTimes(1);
});

it('tries again when the phone will not hand the sound back yet', async () => {
  mockRestore.mockReturnValueOnce(false);
  say('One.');
  finish(0);
  await jest.advanceTimersByTimeAsync(1_000);
  expect(mockRestore).toHaveBeenCalledTimes(2);
});

it('hands the sound back when the recogniser stops listening, not while it is', () => {
  watchListening();
  say('Was it still there?');
  mockRecognition.start?.();
  finish(0);
  expect(mockRestore).not.toHaveBeenCalled();

  mockRecognition.end?.();
  expect(mockRestore).toHaveBeenCalledTimes(1);
});

it('leaves a spoken answer alone when the recogniser closes after it has started', () => {
  watchListening();
  mockRecognition.start?.();
  say('Thanks.');
  mockRecognition.end?.();
  expect(mockRestore).not.toHaveBeenCalled();

  finish(0);
  expect(mockRestore).toHaveBeenCalledTimes(1);
});

it('says whether the phone is speaking', async () => {
  mockBusy.value = true;
  await expect(isSpeaking()).resolves.toBe(true);
});

it('speaks in the chosen voice, and in the phone’s usual one until there is a choice', () => {
  say('Turn left.');
  expect(mockSpoken[0]?.options).not.toHaveProperty('voice');
  expect(mockSpoken[0]?.options.language).toBe('en-GB');

  setSpeakingVoice('daniel');
  say('Turn right.');
  expect(mockSpoken[1]?.options.voice).toBe('daniel');
  expect(mockSpoken[1]?.options.language).toBe('en-GB');
});

it('lets a sample name its own voice, or none', () => {
  setSpeakingVoice('daniel');
  say('A sample.', { voice: 'kate' });
  say('A sample.', { voice: null });

  expect(mockSpoken[0]?.options.voice).toBe('kate');
  expect(mockSpoken[1]?.options).not.toHaveProperty('voice');
});

it('says a line again in the usual voice when the chosen one fails', () => {
  setSpeakingVoice('needs-signal');
  const onError = jest.fn();
  say('Turn left.', { onError });

  finish(0, 'onError');
  expect(mockSpoken[1]?.text).toBe('Turn left.');
  expect(mockSpoken[1]?.options).not.toHaveProperty('voice');
  expect(onError).not.toHaveBeenCalled();
  expect(mockRestore).not.toHaveBeenCalled();

  finish(1, 'onError');
  expect(mockSpoken).toHaveLength(2);
  expect(onError).toHaveBeenCalledTimes(1);
  expect(mockRestore).toHaveBeenCalledTimes(1);
});
