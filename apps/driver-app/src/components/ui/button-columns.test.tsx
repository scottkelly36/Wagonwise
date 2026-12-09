import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { ButtonColumns } from './button-columns';

const buttons = ['a', 'b', 'c', 'd', 'e'].map((id) => <Text key={id} testID={`button-${id}`} />);

describe('ButtonColumns', () => {
  it('shows every button in one column when no height is given (a phone held upright)', async () => {
    await render(<ButtonColumns buttons={buttons} />);
    for (const id of ['a', 'b', 'c', 'd', 'e'])
      expect(screen.getByTestId(`button-${id}`)).toBeTruthy();
  });

  it('still shows every button when the height forces them into columns (a phone on its side)', async () => {
    // 130 dp holds two buttons a column, so three columns: two, two and one.
    await render(<ButtonColumns buttons={buttons} availableHeight={130} />);
    for (const id of ['a', 'b', 'c', 'd', 'e'])
      expect(screen.getByTestId(`button-${id}`)).toBeTruthy();
  });
});
