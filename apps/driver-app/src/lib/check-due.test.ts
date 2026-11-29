import { checksDueResponseSchema, type ChecksDueResponse } from '@wagonwise/contracts/checks';

import { canChangeVehicle, dueRows, dueSummary, mergeDue, needsVehicleChoice } from './check-due';

function template(id: string, name: string) {
  return {
    id,
    companyId: 'acme',
    name,
    appliesTo: 'all' as const,
    vehicleIds: [],
    items: [{ id: 'q', kind: 'note' as const, label: 'Notes', required: false }],
    version: 1,
    createdAt: '2026-10-09T09:00:00.000Z',
    updatedAt: '2026-10-09T09:00:00.000Z',
  };
}

function due(lists: { id: string; name: string; doneToday: boolean }[]): ChecksDueResponse {
  return checksDueResponseSchema.parse({
    vehicle: { id: 'lorry-1', name: 'Big Wagon' },
    lists: lists.map((l) => ({ template: template(l.id, l.name), doneToday: l.doneToday })),
  });
}

describe('mergeDue', () => {
  it('marks a list the server has as done, one on the phone as waiting, and the rest as due', () => {
    const view = mergeDue(
      due([
        { id: 'a', name: 'Tractor unit', doneToday: true },
        { id: 'b', name: 'Trailer', doneToday: false },
        { id: 'c', name: 'Van', doneToday: false },
      ]),
      [{ templateId: 'b', vehicleId: 'lorry-1' }],
    );
    expect(view.rows.map((r) => [r.template.name, r.state])).toEqual([
      ['Tractor unit', 'done'],
      ['Trailer', 'waiting'],
      ['Van', 'due'],
    ]);
  });

  it('does not count a check queued for a different vehicle', () => {
    const view = mergeDue(due([{ id: 'a', name: 'Tractor unit', doneToday: false }]), [
      { templateId: 'a', vehicleId: 'another-lorry' },
    ]);
    expect(view.rows[0]?.state).toBe('due');
  });

  it('has nothing for a driver with no vehicle', () => {
    const view = mergeDue({ vehicle: null, choices: [], lists: [] }, []);
    expect(view).toEqual({ vehicle: null, rows: [], choices: [] });
    expect(dueSummary(view)).toBeUndefined();
    expect(needsVehicleChoice(view)).toBe(false);
  });
});

describe('a driver with no job', () => {
  const choices = [
    { id: 'lorry-1', name: 'Big Wagon' },
    { id: 'lorry-2', name: 'Little Wagon' },
  ];

  it('is asked which vehicle when the firm has lists for several and none is chosen', () => {
    const view = mergeDue({ vehicle: null, choices, lists: [] }, []);
    expect(needsVehicleChoice(view)).toBe(true);
    expect(canChangeVehicle(view)).toBe(false);
    expect(view.choices).toEqual(choices);
    // Nothing to say about a check until a vehicle is chosen.
    expect(dueSummary(view)).toBeUndefined();
  });

  it('checks the vehicle chosen, and can change it only when there is another to pick', () => {
    const chosen = mergeDue(
      checksDueResponseSchema.parse({
        vehicle: choices[0],
        choices,
        lists: [{ template: template('a', 'Tractor unit'), doneToday: false }],
      }),
      [],
    );
    expect(needsVehicleChoice(chosen)).toBe(false);
    expect(canChangeVehicle(chosen)).toBe(true);
    expect(dueSummary(chosen)).toBe('Tractor unit on Big Wagon');

    const only = mergeDue(
      checksDueResponseSchema.parse({
        vehicle: choices[0],
        choices: [choices[0]],
        lists: [{ template: template('a', 'Tractor unit'), doneToday: false }],
      }),
      [],
    );
    expect(canChangeVehicle(only)).toBe(false);
  });

  it('has no choices while a job decides the vehicle (an older server sends none at all)', () => {
    const view = mergeDue(due([{ id: 'a', name: 'Tractor unit', doneToday: false }]), []);
    expect(view.choices).toEqual([]);
    expect(needsVehicleChoice(view)).toBe(false);
    expect(canChangeVehicle(view)).toBe(false);
  });
});

describe('dueSummary', () => {
  it('names the single list due, or counts several, and says nothing when none is due', () => {
    const one = mergeDue(due([{ id: 'a', name: 'Tractor unit', doneToday: false }]), []);
    expect(dueSummary(one)).toBe('Tractor unit on Big Wagon');
    const two = mergeDue(
      due([
        { id: 'a', name: 'Tractor unit', doneToday: false },
        { id: 'b', name: 'Trailer', doneToday: false },
      ]),
      [],
    );
    expect(dueSummary(two)).toBe('2 checks on Big Wagon');
    expect(dueRows(two)).toHaveLength(2);
    const none = mergeDue(due([{ id: 'a', name: 'Tractor unit', doneToday: true }]), []);
    expect(dueSummary(none)).toBeUndefined();
  });
});
