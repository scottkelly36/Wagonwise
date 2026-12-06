import * as SecureStore from 'expo-secure-store';
import { useShiftStore } from './shift-store';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
}));

const getItemAsync = jest.mocked(SecureStore.getItemAsync);
const setItemAsync = jest.mocked(SecureStore.setItemAsync);

beforeEach(() => {
  jest.clearAllMocks();
  useShiftStore.setState({ log: [], rules: 'assimilated_eu', extensionsLeft: 0 });
});

it('records what the driver does and saves it on the phone', async () => {
  await useShiftStore.getState().record('driving', 1000);
  await useShiftStore.getState().record('break', 5000);
  expect(useShiftStore.getState().log).toEqual([
    { kind: 'driving', start: 1000, end: 5000 },
    { kind: 'break', start: 5000 },
  ]);
  expect(setItemAsync).toHaveBeenLastCalledWith(
    'wagonwise.shift',
    expect.stringContaining('break'),
  );
});

it('restores a saved shift, and ignores a damaged one', async () => {
  getItemAsync.mockResolvedValue(
    JSON.stringify({
      log: [{ kind: 'driving', start: 1 }],
      rules: 'gb_domestic',
      extensionsLeft: 9,
    }),
  );
  await useShiftStore.getState().restore();
  expect(useShiftStore.getState()).toMatchObject({ rules: 'gb_domestic', extensionsLeft: 2 });
  expect(useShiftStore.getState().log).toHaveLength(1);

  getItemAsync.mockResolvedValue('{not json');
  await useShiftStore.getState().restore();
  expect(useShiftStore.getState().rules).toBe('gb_domestic');
});

it('clears every recorded activity but keeps the rules the driver chose', async () => {
  useShiftStore.setState({ rules: 'gb_domestic', extensionsLeft: 2 });
  await useShiftStore.getState().record('driving', 1000);
  await useShiftStore.getState().clear();
  expect(useShiftStore.getState().log).toEqual([]);
  expect(useShiftStore.getState()).toMatchObject({ rules: 'gb_domestic', extensionsLeft: 2 });
  expect(setItemAsync).toHaveBeenLastCalledWith(
    'wagonwise.shift',
    expect.stringContaining('gb_domestic'),
  );
});

it('adds, changes and removes entries, saving each on the phone, and says why one is refused', async () => {
  const store = useShiftStore.getState();
  expect(await store.addEntry({ kind: 'driving', start: 1000, end: 5000 }, 10_000)).toBeUndefined();
  expect(await store.addEntry({ kind: 'break', start: 4000, end: 6000 }, 10_000)).toContain(
    'overlaps',
  );
  expect(useShiftStore.getState().log).toEqual([{ kind: 'driving', start: 1000, end: 5000 }]);

  expect(
    await store.updateEntry(0, { kind: 'other_work', start: 1000, end: 6000 }, 10_000),
  ).toBeUndefined();
  expect(useShiftStore.getState().log).toEqual([{ kind: 'other_work', start: 1000, end: 6000 }]);
  expect(setItemAsync).toHaveBeenLastCalledWith(
    'wagonwise.shift',
    expect.stringContaining('other_work'),
  );

  await store.removeEntry(0);
  expect(useShiftStore.getState().log).toEqual([]);
});
