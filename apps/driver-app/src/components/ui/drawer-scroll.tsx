import type { ReactNode } from 'react';
import { ScrollView } from 'react-native';

interface Props {
  /** Space between the sheet's rows (what the sheet's own `gap` was before it scrolled). */
  readonly gap?: number;
  readonly children: ReactNode;
}

/**
 * The contents of a bottom drawer on the map (a hazard, a parking spot, a fuel station, a closure). The drawer itself is capped at
 * 92% of the screen's height, and this scrolls inside it: on a phone held on its side the screen is under 400 dp tall and a drawer
 * that was tall enough for a portrait phone had its title off the top and nothing to scroll to reach its buttons.
 * Takes only the room it needs, so a short drawer is as short as it was.
 */
export function DrawerScroll({ gap = 4, children }: Props) {
  return (
    <ScrollView
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ gap }}
      showsVerticalScrollIndicator={false}
      bounces={false}
    >
      {children}
    </ScrollView>
  );
}

/** The most of the screen a drawer may take, leaving the map showing above it. */
export const DRAWER_MAX_HEIGHT = '92%';
