import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import {
  listQueuedCheckSummaries,
  readChecksDue,
  readChosenCheckVehicle,
  saveChecksDue,
  saveChosenCheckVehicle,
} from '../db/check-queue';
import { CHECKS_DUE_KEY, PENDING_CHECKS_KEY } from '../hooks/use-check-queue-flush';
import { useAccessToken } from '../hooks/use-access-token';
import { mergeDue, type DueView } from '../lib/check-due';
import * as checksApi from './checks';

/** How often a screen showing the checks asks again. A job assigned while the app is open brings its vehicle's
 *  lists with it, and a colleague may do a check on the same vehicle. */
const CHECKS_POLL_MS = 60_000;

/** The vehicle a driver with no job chose to check. `null` for none, so it is told apart from "not read yet". */
const CHOSEN_VEHICLE_KEY = ['check-vehicle-choice'] as const;

/**
 * The check lists for the vehicle on the driver's current job, each marked due, waiting to send, or done. A driver with no job
 * (an owner-driver, or a driver at the yard in the morning) checks the vehicle they chose, which is remembered on the phone, or the
 * firm's only one; `choose` sets it, and `undefined` clears it so they are asked again.
 *
 * The last answer is kept on the phone, so a driver who is offline at the vehicle can still start the check: the
 * lists were fetched earlier, when there was signal. With no signal and nothing kept there is simply nothing to
 * show, and the Jobs tab carries on as it did.
 */
export function useChecksDue(): {
  readonly view: DueView | undefined;
  readonly isPending: boolean;
  readonly refetch: () => void;
  readonly choose: (vehicleId: string | undefined) => Promise<void>;
} {
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();
  const chosen = useQuery({
    queryKey: CHOSEN_VEHICLE_KEY,
    queryFn: async () => (await readChosenCheckVehicle()) ?? null,
    staleTime: Infinity,
  });
  const chosenId = chosen.data ?? undefined;
  const due = useQuery({
    // Starts once the saved choice has been read, and asks again when it changes.
    enabled: chosen.isFetched,
    queryKey: [...CHECKS_DUE_KEY, chosenId ?? null],
    queryFn: async () => {
      try {
        const fresh = await checksApi.getChecksDue(accessToken, chosenId);
        await saveChecksDue(fresh, chosenId);
        return fresh;
      } catch (error) {
        const kept = await readChecksDue(chosenId);
        if (kept === undefined) throw error;
        return kept;
      }
    },
    refetchInterval: CHECKS_POLL_MS,
    retry: false,
  });
  const queued = useQuery({
    queryKey: PENDING_CHECKS_KEY,
    queryFn: listQueuedCheckSummaries,
  });

  const view = useMemo(
    () => (due.data === undefined ? undefined : mergeDue(due.data, queued.data ?? [])),
    [due.data, queued.data],
  );
  const choose = useCallback(
    async (vehicleId: string | undefined): Promise<void> => {
      await saveChosenCheckVehicle(vehicleId);
      queryClient.setQueryData(CHOSEN_VEHICLE_KEY, vehicleId ?? null);
    },
    [queryClient],
  );
  return {
    view,
    isPending: due.isPending,
    refetch: () => void due.refetch(),
    choose,
  };
}
