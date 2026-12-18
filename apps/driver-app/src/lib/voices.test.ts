import { automaticVoice, britishVoices, type PhoneVoice } from './voices';

const voice = (identifier: string, over: Partial<PhoneVoice> = {}): PhoneVoice => ({
  identifier,
  name: identifier,
  language: 'en-GB',
  quality: 'Enhanced',
  ...over,
});

it('offers only British voices', () => {
  const options = britishVoices([
    voice('en-us-x-sfg-local', { language: 'en-US' }),
    voice('en-gb-x-gba-local'),
    voice('fr-fr-x-fra-local', { language: 'fr-FR' }),
    voice('older', { language: 'en_GB' }),
  ]);
  expect(options.map((o) => o.id)).toEqual(['en-gb-x-gba-local', 'older']);
});

it('never picks a voice that needs signal over one that does not', () => {
  const options = britishVoices([
    voice('en-gb-x-gba-network'),
    voice('en-gb-x-gbb-local', { quality: 'Default' }),
  ]);
  expect(options.map((o) => o.id)).toEqual(['en-gb-x-gbb-local', 'en-gb-x-gba-network']);
  expect(automaticVoice(options)?.id).toBe('en-gb-x-gbb-local');
  expect(options[1]?.needsSignal).toBe(true);
});

it('picks nothing when every British voice needs signal', () => {
  expect(automaticVoice(britishVoices([voice('en-gb-x-gba-network')]))).toBeUndefined();
});

it('puts Android’s own pick for the language first, and numbers voices in the order shown', () => {
  const options = britishVoices([
    voice('en-gb-x-gbb-local'),
    voice('en-GB-language'),
    voice('en-gb-x-gba-local'),
  ]);
  expect(options.map((o) => [o.id, o.label])).toEqual([
    ['en-GB-language', 'British voice 1'],
    ['en-gb-x-gba-local', 'British voice 2'],
    ['en-gb-x-gbb-local', 'British voice 3'],
  ]);
});

it('puts an iPhone’s Premium voice above Enhanced above the built-in one, and leaves out the joke voices', () => {
  const apple = (identifier: string, name: string, quality = 'Default') =>
    voice(identifier, { name, quality });
  const options = britishVoices([
    apple('com.apple.voice.compact.en-GB.Daniel', 'Daniel'),
    apple('com.apple.voice.enhanced.en-GB.Kate', 'Kate', 'Enhanced'),
    apple('com.apple.voice.premium.en-GB.Malcolm', 'Malcolm'),
    apple('com.apple.eloquence.en-GB.Grandpa', 'Grandpa'),
    apple('com.apple.speech.synthesis.voice.Zarvox', 'Zarvox'),
  ]);
  expect(options.map((o) => [o.label, o.grade])).toEqual([
    ['Malcolm', 'premium'],
    ['Kate', 'enhanced'],
    ['Daniel', 'standard'],
  ]);
});
