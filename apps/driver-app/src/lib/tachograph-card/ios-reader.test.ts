import { fromBase64, toBase64 } from './base64';
import { downloadDriverCard } from './download-card';
import { createSmartCardProvider, type SmartCardReaderNative } from './ios-reader';
import { SimulatedCard } from './simulated-card';

const refused = (code: string) => Object.assign(new Error(code), { code });

/** The iPhone module as it would behave, with the pretend card in its slot. */
function phone(card: SimulatedCard, over: Partial<SmartCardReaderNative> = {}) {
  const calls: string[] = [];
  const native: SmartCardReaderNative = {
    readers: async () => ({ available: true, slots: ['A USB reader'] }),
    cardState: async () => 'valid',
    connect: async () => toBase64(await card.powerOn()),
    transmit: async (command) => toBase64(await card.transmit(fromBase64(command))),
    disconnect: () => {
      calls.push('disconnect');
      void card.powerOff();
    },
    ...over,
  };
  return { native, calls };
}

const said: string[] = [];
const open = (native: SmartCardReaderNative, timeoutMs?: number) =>
  createSmartCardProvider(
    native,
    (line) => said.push(line),
    async () => undefined,
    timeoutMs,
  ).open();

beforeEach(() => {
  said.length = 0;
});

describe('the card reader on an iPhone', () => {
  it('gives the same file as the card would, and lets the card go afterwards', async () => {
    const { native, calls } = phone(new SimulatedCard({ secondGeneration: 'v2' }));
    const now = () => new Date('2026-12-03T10:00:00Z');
    const through = await downloadDriverCard(await open(native), { now });
    const direct = await downloadDriverCard(new SimulatedCard({ secondGeneration: 'v2' }), { now });
    expect(through.ddd).toEqual(direct.ddd);
    expect(through.markedOnCard).toBe(true);
    expect(calls).toEqual(['disconnect']);
    expect(said).toContain('iOS lists these readers: A USB reader');
  });

  it('waits for a reader that is slow to appear, and for a card still being looked at', async () => {
    let lists = 0;
    let states = 0;
    const { native } = phone(new SimulatedCard(), {
      readers: async () => ({ available: true, slots: ++lists < 3 ? [] : ['A USB reader'] }),
      cardState: async () => (++states < 3 ? 'probing' : 'valid'),
    });
    await downloadDriverCard(await open(native));
    expect(lists).toBe(3);
    expect(states).toBe(3);
  });

  it('says there is no reader when iOS gives no slot manager, and logs that it was that', async () => {
    const { native } = phone(new SimulatedCard(), {
      readers: async () => ({ available: false, slots: [] }),
    });
    await expect(open(native)).rejects.toMatchObject({ code: 'no_reader' });
    expect(said).toContain('iOS gave the app no smart-card slot manager');
  });

  it('says there is no reader when none ever appears', async () => {
    const { native } = phone(new SimulatedCard(), {
      readers: async () => ({ available: true, slots: [] }),
    });
    await expect(open(native)).rejects.toMatchObject({ code: 'no_reader' });
  });

  it.each([
    ['empty', 'no_card'],
    ['mute', 'no_card'],
    ['probing', 'no_card'],
    ['missing', 'no_reader'],
  ])('a slot that is %s reads as %s', async (state, code) => {
    const { native } = phone(new SimulatedCard(), { cardState: async () => state });
    const reader = await open(native);
    await expect(reader.powerOn()).rejects.toMatchObject({ code });
  });

  it.each([
    ['ERR_CARD_REMOVED', 'card_removed'],
    ['ERR_NO_READER', 'no_reader'],
    ['ERR_TRANSMIT', 'read_failed'],
    ['ERR_SESSION', 'read_failed'],
  ])('turns %s from the phone into %s', async (native_, code) => {
    const { native } = phone(new SimulatedCard(), {
      transmit: async () => Promise.reject(refused(native_)),
    });
    await expect(downloadDriverCard(await open(native))).rejects.toMatchObject({ code });
  });

  it('gives up on a reader that never answers', async () => {
    const { native, calls } = phone(new SimulatedCard(), {
      transmit: () => new Promise<string>(() => undefined),
    });
    await expect(downloadDriverCard(await open(native, 20))).rejects.toMatchObject({
      code: 'read_failed',
    });
    expect(calls).toEqual(['disconnect']);
  });
});
