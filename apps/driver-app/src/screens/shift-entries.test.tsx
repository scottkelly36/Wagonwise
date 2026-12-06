import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

import ShiftEntriesScreen from '../app/shift-entries';
import { useShiftStore } from '../state/shift-store';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View };
});
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
}));
// The pickers are native; this stands in for one: pressing it moves the time on by `shiftMinutes`.
const mockPicker = { shiftMinutes: 0 };
jest.mock('../components/date-time-field', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return {
    DateTimeField: ({
      label,
      value,
      onChange,
      testID,
    }: {
      label: string;
      value: Date;
      onChange: (d: Date) => void;
      testID: string;
    }) => (
      <TouchableOpacity
        onPress={() => onChange(new Date(value.getTime() + mockPicker.shiftMinutes * 60_000))}
        testID={`${testID}-button`}
      >
        <Text>{label}</Text>
      </TouchableOpacity>
    ),
  };
});

jest.setTimeout(30_000);

const MIN = 60_000;
let alertSpy: jest.SpyInstance;

/** Presses the button with this text in the dialog the screen raised last. */
const pressDialogButton = async (text: string): Promise<void> => {
  const buttons = alertSpy.mock.calls.at(-1)?.[2] as AlertButton[];
  await act(async () => {
    buttons.find((b) => b.text === text)?.onPress?.();
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockPicker.shiftMinutes = 0;
  useShiftStore.setState({ log: [], rules: 'gb_domestic', extensionsLeft: 1 });
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

describe('Recent entries', () => {
  it('says when nothing is recorded, and offers no clear button', async () => {
    await render(<ShiftEntriesScreen />);
    expect(screen.getByTestId('entries-empty')).toBeTruthy();
    expect(screen.queryByTestId('shift-clear')).toBeNull();
  });

  it('lists the entries newest first', async () => {
    const t = Date.now();
    useShiftStore.setState({
      log: [
        { kind: 'rest', start: t - 600 * MIN, end: t - 300 * MIN },
        { kind: 'driving', start: t - 60 * MIN },
      ],
    });
    await render(<ShiftEntriesScreen />);
    expect(screen.getByTestId('entry-1')).toHaveTextContent(/Driving.*still going on/);
    expect(screen.getByTestId('entry-0')).toHaveTextContent(/Rest.*5h 00m/);
  });

  it("deletes a test route's driving after asking, and leaves the driver's rules alone", async () => {
    const t = Date.now();
    useShiftStore.setState({ log: [{ kind: 'driving', start: t - 30 * MIN }] });
    await render(<ShiftEntriesScreen />);
    await fireEvent.press(screen.getByTestId('entry-0'));
    await fireEvent.press(screen.getByTestId('entry-delete'));
    expect(alertSpy).toHaveBeenCalledWith(
      'Delete this entry?',
      expect.any(String),
      expect.any(Array),
    );
    expect(useShiftStore.getState().log).toHaveLength(1);

    await pressDialogButton('Delete');
    await waitFor(() => expect(useShiftStore.getState().log).toEqual([]));
    expect(useShiftStore.getState()).toMatchObject({ rules: 'gb_domestic', extensionsLeft: 1 });
  });

  it('keeps an entry when the driver says keep it', async () => {
    const t = Date.now();
    useShiftStore.setState({ log: [{ kind: 'driving', start: t - 30 * MIN }] });
    await render(<ShiftEntriesScreen />);
    await fireEvent.press(screen.getByTestId('entry-0'));
    await fireEvent.press(screen.getByTestId('entry-delete'));
    await pressDialogButton('Keep it');
    expect(useShiftStore.getState().log).toHaveLength(1);
  });

  it('adds an entry the driver did not record', async () => {
    await render(<ShiftEntriesScreen />);
    await fireEvent.press(screen.getByTestId('entry-add'));
    await fireEvent.press(screen.getByTestId('entry-kind-other_work-button'));
    await fireEvent.press(screen.getByTestId('entry-save'));
    await waitFor(() => expect(useShiftStore.getState().log).toHaveLength(1));
    expect(useShiftStore.getState().log[0]).toMatchObject({ kind: 'other_work' });
    expect(screen.queryByTestId('entry-form')).toBeNull();
  });

  it('says why an entry cannot be saved, and keeps the form open to fix it', async () => {
    const t = Date.now();
    useShiftStore.setState({ log: [{ kind: 'driving', start: t - 30 * MIN }] });
    await render(<ShiftEntriesScreen />);
    await fireEvent.press(screen.getByTestId('entry-add'));
    await fireEvent.press(screen.getByTestId('entry-save'));
    expect(await screen.findByTestId('entry-problem')).toHaveTextContent(/overlaps another entry/);
    expect(screen.getByTestId('entry-form')).toBeTruthy();
    expect(useShiftStore.getState().log).toHaveLength(1);

    await fireEvent.press(screen.getByTestId('entry-cancel'));
    expect(screen.queryByTestId('entry-form')).toBeNull();
  });

  it('changes the times of an entry', async () => {
    const t = Date.now();
    useShiftStore.setState({ log: [{ kind: 'driving', start: t - 180 * MIN, end: t - 60 * MIN }] });
    await render(<ShiftEntriesScreen />);
    await fireEvent.press(screen.getByTestId('entry-0'));
    mockPicker.shiftMinutes = -30;
    await fireEvent.press(screen.getByTestId('entry-end-button'));
    await fireEvent.press(screen.getByTestId('entry-save'));
    await waitFor(() => expect(screen.queryByTestId('entry-form')).toBeNull());
    const [entry] = useShiftStore.getState().log;
    expect((entry?.end ?? 0) - (entry?.start ?? 0)).toBe(90 * MIN);
  });

  it('clears everything only after asking, and keeps the rules', async () => {
    const t = Date.now();
    useShiftStore.setState({ log: [{ kind: 'driving', start: t - 30 * MIN }] });
    await render(<ShiftEntriesScreen />);
    await fireEvent.press(screen.getByTestId('shift-clear'));
    expect(alertSpy).toHaveBeenCalledWith(
      'Clear everything recorded?',
      expect.any(String),
      expect.any(Array),
    );
    expect(useShiftStore.getState().log).toHaveLength(1);

    await pressDialogButton('Clear everything');
    await waitFor(() => expect(useShiftStore.getState().log).toEqual([]));
    expect(useShiftStore.getState().rules).toBe('gb_domestic');
  });
});
