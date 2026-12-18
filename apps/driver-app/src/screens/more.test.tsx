import { fireEvent, render, screen } from '@testing-library/react-native';
import { Alert, Linking, Platform, Share } from 'react-native';

import MoreScreen from '../app/(tabs)/more';
import { useAuthStore } from '../state/auth-store';

const mockReplace = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, replace: mockReplace }) }));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual<object>('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('../api/use-sign-in-options', () => ({
  useSignInOptions: () => ({ data: { passwordSignIn: false } }),
}));
jest.mock('../api/use-identity', () => ({
  useDeleteAccount: () => ({ mutate: jest.fn(), isPending: false, isError: false }),
}));

const mockSetPushes = jest.fn();
let mockNews = { pushes: true, failed: false };
jest.mock('../hooks/use-announcement-preference', () => ({
  useAnnouncementPreference: () => ({ ...mockNews, setPushes: mockSetPushes }),
}));

// The first render in a file loads the React Native modules, which can pass Jest's 5 s default on a busy runner.
jest.setTimeout(30_000);

const signOut = jest.fn(() => Promise.resolve());

beforeEach(() => {
  jest.clearAllMocks();
  mockNews = { pushes: true, failed: false };
  useAuthStore.setState({
    state: {
      status: 'signedIn',
      accessToken: 'a',
      refreshToken: 'r',
      driver: { id: 'd1', identifier: '+447700900000', createdAt: '2026-11-01T00:00:00.000Z' },
    },
    signOut,
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('More screen', () => {
  it('asks before signing out, and does nothing on Cancel', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(<MoreScreen />);
    await fireEvent.press(screen.getByTestId('sign-out-button'));

    expect(signOut).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledTimes(1);
    const buttons = alert.mock.calls[0]?.[2] ?? [];
    expect(buttons.map((b) => b.text)).toEqual(['Cancel', 'Sign out']);
    expect(buttons[0]?.onPress).toBeUndefined();
  });

  it('signs out and goes to the sign-in screen when the driver confirms', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(<MoreScreen />);
    await fireEvent.press(screen.getByTestId('sign-out-button'));

    alert.mock.calls[0]?.[2]?.[1]?.onPress?.();
    await Promise.resolve();
    expect(signOut).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    expect(mockReplace).toHaveBeenCalledWith('/sign-in');
  });

  it('opens the share sheet with the Play link on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    await render(<MoreScreen />);
    await fireEvent.press(screen.getByTestId('share-app-button'));

    expect(share).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0]?.[0].message).toContain('com.wagonwise.driverapp');
  });

  it('opens the Play Store listing to rate, and the web page when that fails', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const open = jest
      .spyOn(Linking, 'openURL')
      .mockRejectedValueOnce(new Error('no store'))
      .mockResolvedValue(undefined);
    await render(<MoreScreen />);
    await fireEvent.press(screen.getByTestId('rate-app-button'));

    expect(open).toHaveBeenCalledWith('market://details?id=com.wagonwise.driverapp');
    await Promise.resolve();
    await Promise.resolve();
    expect(open).toHaveBeenCalledWith(
      'https://play.google.com/store/apps/details?id=com.wagonwise.driverapp',
    );
  });

  it('opens the App Store page to write a review on an iPhone, and still has Share', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<MoreScreen />);
    await fireEvent.press(screen.getByTestId('rate-app-button'));

    expect(open).toHaveBeenCalledWith(
      'https://apps.apple.com/gb/app/id6827935469?action=write-review',
    );
    expect(screen.getByTestId('share-app-button')).toBeTruthy();
  });

  describe('notifications from WagonWise', () => {
    it('shows the switch on, which is the default, and turns it off when tapped', async () => {
      await render(<MoreScreen />);
      const toggle = screen.getByTestId('news-switch');
      expect(toggle.props.value).toBe(true);
      await fireEvent(toggle, 'valueChange', false);
      expect(mockSetPushes).toHaveBeenCalledWith(false);
    });

    it('shows it off when the driver has turned it off', async () => {
      mockNews = { pushes: false, failed: false };
      await render(<MoreScreen />);
      expect(screen.getByTestId('news-switch').props.value).toBe(false);
    });

    it('says so when a change did not save, and otherwise says what the notifications are', async () => {
      await render(<MoreScreen />);
      expect(screen.getByTestId('news-note').props.children).toMatch(/never a sound/);
      mockNews = { pushes: true, failed: true };
      await render(<MoreScreen />);
      expect(screen.getAllByTestId('news-note').at(-1)?.props.children).toMatch(/did not save/);
    });
  });
});

it('opens the voice screen', async () => {
  await render(<MoreScreen />);
  await fireEvent.press(screen.getByTestId('voice-button'));
  expect(mockPush).toHaveBeenCalledWith('/voice');
});
