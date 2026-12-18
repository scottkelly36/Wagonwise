import { ordinal, roadLabel } from './turn-card';

it.each([
  [1, '1st'],
  [2, '2nd'],
  [3, '3rd'],
  [4, '4th'],
  [11, '11th'],
  [12, '12th'],
  [13, '13th'],
  [21, '21st'],
])('counts %i as %s', (n, words) => {
  expect(ordinal(n)).toBe(words);
});

describe('the road on the turn card', () => {
  it('leads with the name and keeps the numbers as badges', () => {
    expect(roadLabel(['Rotary Way', 'A6079'])).toEqual({ title: 'Rotary Way', refs: ['A6079'] });
  });

  it('leads with the number when there is no name, leaving out European route numbers', () => {
    expect(roadLabel(['A69', 'E 18'])).toEqual({ title: 'A69', refs: [] });
    expect(roadLabel(['A1(M)', 'M1'])).toEqual({ title: 'A1(M)', refs: ['M1'] });
  });

  it('has nothing to show for an unnamed road', () => {
    expect(roadLabel([])).toEqual({ title: undefined, refs: [] });
  });
});
