import type { ManeuverDto } from '@wagonwise/contracts/routing';
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { UpcomingTurn } from '../lib/turn-guidance';
import { TurnBanner } from './turn-banner';

const mockLandscape = { value: false };
jest.mock('../hooks/use-landscape', () => ({ useLandscape: () => mockLandscape.value }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(),
}));

function maneuver(extra: Partial<ManeuverDto> = {}): ManeuverDto {
  return {
    kind: 'left',
    text: 'Turn left.',
    speech: 'Turn left.',
    streetNames: [],
    lengthM: 100,
    beginShapeIndex: 0,
    ...extra,
  };
}

function upcoming(extra: Partial<UpcomingTurn> = {}): UpcomingTurn {
  return {
    index: 1,
    maneuver: maneuver(),
    distanceM: 275,
    onRoundabout: false,
    then: undefined,
    ...extra,
  };
}

const roundabout = maneuver({
  kind: 'roundabout',
  text: 'Enter the roundabout and take the 3rd exit onto A6079.',
  streetNames: ['Rotary Way', 'A6079'],
  roundaboutExit: 3,
  roundaboutTurnDeg: 80,
});

const lanes = [
  { arrows: ['left' as const] },
  { arrows: ['straight' as const, 'right' as const], use: 'right' as const },
];

const onReplan = jest.fn();
const onToggleMute = jest.fn();

function show(next: UpcomingTurn | undefined, offRoute = false) {
  return render(
    <TurnBanner
      next={next}
      offRoute={offRoute}
      muted={false}
      replanning={false}
      replanFailed={false}
      onToggleMute={onToggleMute}
      onReplan={onReplan}
    />,
  );
}

beforeEach(() => {
  mockLandscape.value = false;
  jest.clearAllMocks();
});

it('shows the distance, the road and its number', async () => {
  await show(upcoming({ maneuver: maneuver({ streetNames: ['Hencotes', 'B6305'] }) }));

  expect(screen.getByTestId('turn-distance')).toHaveTextContent('300 yd');
  expect(screen.getByTestId('turn-road')).toHaveTextContent('Hencotes');
  expect(screen.getByText('B6305')).toBeTruthy();
});

it('shows the instruction when the step has no road name', async () => {
  await show(upcoming());
  expect(screen.getByTestId('turn-road')).toHaveTextContent('Turn left.');
});

it('shows a roundabout’s exit number, in words and on the sign', async () => {
  await show(upcoming({ maneuver: roundabout }));

  expect(screen.getByTestId('turn-exit')).toHaveTextContent('3rd exit');
  expect(screen.getByTestId('roundabout-sign')).toHaveTextContent('3');
  expect(screen.getByTestId('roundabout-exit-arrow')).toBeTruthy();
});

it('keeps the number up while going round, counting down to the exit', async () => {
  await show(upcoming({ maneuver: roundabout, onRoundabout: true, distanceM: 40 }));
  expect(screen.getByTestId('turn-exit')).toHaveTextContent('to 3rd exit');
});

it('draws no exit arrow for a plan that does not say which way the exit points', async () => {
  await show(upcoming({ maneuver: { ...roundabout, roundaboutTurnDeg: undefined } }));

  expect(screen.getByTestId('roundabout-sign')).toHaveTextContent('3');
  expect(screen.queryByTestId('roundabout-exit-arrow')).toBeNull();
});

it.each([false, true])('shows which lanes to be in (on its side: %s)', async (landscape) => {
  mockLandscape.value = landscape;
  await show(upcoming({ maneuver: maneuver({ kind: 'right', lanes }) }));

  expect(screen.getByTestId('lane-strip')).toBeTruthy();
  expect(screen.getAllByTestId('lane-use')).toHaveLength(1);
  expect(screen.getAllByTestId('lane-other')).toHaveLength(1);
  expect(screen.getByLabelText('Use lane 2 (right) of 2, counting from the left')).toBeTruthy();
});

it('holds the lanes back until the junction is near', async () => {
  await show(upcoming({ maneuver: maneuver({ lanes }), distanceM: 1500 }));
  expect(screen.queryByTestId('lane-strip')).toBeNull();
});

it('shows the turn that follows closely', async () => {
  await show(upcoming({ then: maneuver({ kind: 'right', text: 'Turn right.' }) }));
  expect(screen.getByTestId('turn-then')).toBeTruthy();
});

it('offers to re-plan once off the route, and only when tapped', async () => {
  await show(undefined, true);
  expect(onReplan).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByTestId('replan-button'));
  expect(onReplan).toHaveBeenCalledTimes(1);
});

it('can be muted', async () => {
  await show(upcoming());
  await fireEvent.press(screen.getByTestId('turn-mute-button'));
  expect(onToggleMute).toHaveBeenCalled();
});
