import { useWindowDimensions } from 'react-native';

/**
 * True when the screen is wider than it is tall: a phone held (or cradled) on its side. The window follows the phone's rotation, so
 * this changes by itself when the driver turns it. Screens with floating buttons use it to pick a layout that leaves the map showing,
 * since a landscape phone is under 400 dp tall.
 */
export function useLandscape(): boolean {
  const { width, height } = useWindowDimensions();
  return width > height;
}
