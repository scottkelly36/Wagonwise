import { splitIntoColumns } from './button-columns';

const seven = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

describe('splitIntoColumns', () => {
  it('keeps one column when there is no height to go by yet', () => {
    expect(splitIntoColumns(seven, undefined)).toEqual([seven]);
    expect(splitIntoColumns(seven, 0)).toEqual([seven]);
  });

  it('keeps one column when everything fits', () => {
    // Seven 52 dp buttons with 12 between them need 7 * 52 + 6 * 12 = 436.
    expect(splitIntoColumns(seven, 436)).toEqual([seven]);
    expect(splitIntoColumns(seven, 800)).toEqual([seven]);
  });

  it('splits evenly into as many columns as the height needs', () => {
    // 260 dp holds four (4 * 52 + 3 * 12 = 244): seven buttons go four and three.
    expect(splitIntoColumns(seven, 260)).toEqual([
      ['a', 'b', 'c', 'd'],
      ['e', 'f', 'g'],
    ]);
    // 180 dp holds three, so three columns; spread as three, two and two, not three, three and one.
    expect(splitIntoColumns(seven, 180)).toEqual([
      ['a', 'b', 'c'],
      ['d', 'e'],
      ['f', 'g'],
    ]);
  });

  it('still puts one button in a column when the height is tiny', () => {
    expect(splitIntoColumns(['a', 'b'], 10)).toEqual([['a'], ['b']]);
  });

  it('has no columns for no buttons', () => {
    expect(splitIntoColumns([], 300)).toEqual([]);
  });
});
