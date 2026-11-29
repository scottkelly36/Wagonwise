import type { FleetVehicleDto } from '@wagonwise/contracts/fleet';
import { describe, expect, it } from 'vitest';
import {
  coverProblem,
  lastCoverDay,
  noRegularVehicle,
  ukToday,
  vehicleName,
  vehicleSummary,
} from './driver-vehicle';

const vehicles = [
  { id: 'a', name: 'Big Wagon', registration: 'AB12 CDE' },
  { id: 'b', name: 'Spare' },
] as FleetVehicleDto[];

describe('what the Drivers table says about a driver’s vehicles', () => {
  it('names a vehicle with its registration, and says so when it has gone from the fleet', () => {
    expect(vehicleName(vehicles, 'a')).toBe('Big Wagon (AB12 CDE)');
    expect(vehicleName(vehicles, 'b')).toBe('Spare');
    expect(vehicleName(vehicles, 'gone')).toBe('A vehicle that is no longer in the fleet');
    expect(vehicleName(vehicles, undefined)).toBe('');
  });

  it('shows the regular vehicle, and a cover only while it lasts', () => {
    const link = { usualVehicleId: 'a', coverVehicleId: 'b', coverUntil: '2026-12-12' };
    expect(vehicleSummary(link, vehicles, '2026-12-12')).toEqual({
      regular: 'Big Wagon (AB12 CDE)',
      cover: 'Spare until 12 Dec',
    });
    // The day after, the cover is over and the regular vehicle is back.
    expect(vehicleSummary(link, vehicles, '2026-12-13')).toEqual({
      regular: 'Big Wagon (AB12 CDE)',
      cover: undefined,
    });
    expect(vehicleSummary({}, vehicles, '2026-12-13')).toEqual({
      regular: undefined,
      cover: undefined,
    });
  });
});

describe('a driver with no regular vehicle', () => {
  it('needs nothing in a firm of one vehicle, and is warned about in a firm of several', () => {
    expect(noRegularVehicle(1)).toEqual({
      text: 'Your only vehicle (nothing to set)',
      warning: false,
    });
    expect(noRegularVehicle(0).warning).toBe(false);
    expect(noRegularVehicle(2)).toEqual({
      text: 'None given: no daily check without a job',
      warning: true,
    });
  });
});

describe('the cover form', () => {
  it('needs a last day for a cover, not in the past and within the limit', () => {
    expect(coverProblem('', '', '2026-12-01')).toBeUndefined();
    expect(coverProblem('b', '', '2026-12-01')).toBe('Choose the last day of the cover.');
    expect(coverProblem('b', '2026-11-30', '2026-12-01')).toContain('in the past');
    expect(coverProblem('b', '2026-12-01', '2026-12-01')).toBeUndefined();
    expect(coverProblem('b', lastCoverDay('2026-12-01'), '2026-12-01')).toBeUndefined();
    expect(coverProblem('b', '2027-06-01', '2026-12-01')).toContain('at most 120 days');
  });

  it('works out the UK day, which is not always the UTC day', () => {
    // 23:30 UTC on a summer night is already the next day in the UK.
    expect(ukToday(new Date('2026-07-01T23:30:00Z'))).toBe('2026-07-02');
    expect(ukToday(new Date('2026-01-01T23:30:00Z'))).toBe('2026-01-01');
  });
});
