import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useVoiceStore } from '../state/voice-store';

/** Reads the driver's voice choice and the phone's voices at start, and the voices again each time the app comes back. */
export function useVoiceList(): void {
  const restore = useVoiceStore((s) => s.restore);
  const refresh = useVoiceStore((s) => s.refresh);

  useEffect(() => {
    void restore();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => subscription.remove();
  }, [restore, refresh]);
}
