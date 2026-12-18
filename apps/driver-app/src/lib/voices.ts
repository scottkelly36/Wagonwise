/**
 * Which of the phone's voices to speak with (docs/modules.md, "Voices"). The phone's own list is only names and codes, so this
 * works out which are British, which are worth offering, and which would need signal to speak.
 */

/** What the phone says about one of its voices (`expo-speech`'s `Voice`). */
export interface PhoneVoice {
  readonly identifier: string;
  readonly name: string;
  readonly language: string;
  readonly quality: string;
}

export interface VoiceOption {
  readonly id: string;
  /** What the driver sees. Android voices only have codes, so they are numbered. */
  readonly label: string;
  /** A voice the engine says is made online, so it can fail where there is no signal. */
  readonly needsSignal: boolean;
  readonly grade: 'premium' | 'enhanced' | 'standard';
}

/** Apple's joke voices and its robotic "Eloquence" set: all listed as English, none fit for directions. */
const NOT_FOR_DIRECTIONS = ['com.apple.eloquence.', 'com.apple.speech.synthesis.voice.'];

const GRADE_ORDER = { premium: 0, enhanced: 1, standard: 2 } as const;

function isBritish(voice: PhoneVoice): boolean {
  return voice.language.replace('_', '-').toLowerCase() === 'en-gb';
}

/** An iPhone says "Default" for its Premium voices, so the grade is read from the identifier first. */
function gradeOf(voice: PhoneVoice): VoiceOption['grade'] {
  if (voice.identifier.includes('.premium.')) return 'premium';
  if (voice.identifier.includes('.enhanced.')) return 'enhanced';
  // Android marks every voice of a good engine as enhanced, which tells the driver nothing.
  return voice.identifier.startsWith('com.apple.') && voice.quality === 'Enhanced'
    ? 'enhanced'
    : 'standard';
}

/** Google's Android voices end in `-network` or `-local`. Other engines may not say, and are taken to work without signal. */
function needsSignal(identifier: string): boolean {
  return identifier.toLowerCase().endsWith('-network');
}

/** The engine's own pick for the language on Android: the one most likely to be downloaded already. */
function isEngineDefault(identifier: string): boolean {
  return identifier.toLowerCase().endsWith('-language');
}

/** The phone's British voices, best first: ones that work without signal, then the better grade. */
export function britishVoices(voices: readonly PhoneVoice[]): VoiceOption[] {
  const british = voices
    .filter(
      (voice) =>
        isBritish(voice) && !NOT_FOR_DIRECTIONS.some((p) => voice.identifier.startsWith(p)),
    )
    .map((voice) => ({
      id: voice.identifier,
      // A name that is only the code is left to be numbered.
      name: voice.name === voice.identifier ? undefined : voice.name,
      needsSignal: needsSignal(voice.identifier),
      grade: gradeOf(voice),
    }))
    .sort(
      (a, b) =>
        Number(a.needsSignal) - Number(b.needsSignal) ||
        GRADE_ORDER[a.grade] - GRADE_ORDER[b.grade] ||
        Number(isEngineDefault(b.id)) - Number(isEngineDefault(a.id)) ||
        a.id.localeCompare(b.id),
    );

  return british.map(({ name, ...voice }, index) => ({
    ...voice,
    label: name ?? `British voice ${index + 1}`,
  }));
}

/** The voice used when the driver has not chosen one. Never one that needs signal. */
export function automaticVoice(options: readonly VoiceOption[]): VoiceOption | undefined {
  return options.find((option) => !option.needsSignal);
}
