import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen } from '@testing-library/react';

import { SelectIds, SelectIdsProps } from './selectIds';

const theme = createTheme({ cssVariables: true });

const renderSelect = (props: Partial<SelectIdsProps> = {}) => {
  const onChange = vi.fn();
  const search = vi.fn();

  render(
    <ThemeProvider theme={theme}>
      <SelectIds
        label="Articles"
        options={['a', 'b']}
        labelFor={id => ({ a: 'Article A', b: 'Article B' })[id] ?? id}
        search={search}
        values={[]}
        labels={{}}
        onChange={onChange}
        {...props}
      />
    </ThemeProvider>
  );

  return { onChange, search };
};

describe('SelectIds', () => {
  it('names a chosen value by its saved name, even when it is not an option', () => {
    renderSelect({ values: ['x'], labels: { x: 'Saved article' } });

    expect(screen.getByRole('button', { name: 'Saved article' })).toBeVisible();
  });

  it('adds the option that is picked', () => {
    const { onChange } = renderSelect({ values: ['a'] });

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Articles' }));
    fireEvent.click(screen.getByRole('option', { name: 'Article B' }));

    expect(onChange).toHaveBeenCalledWith(['a', 'b']);
  });

  it('searches with what is typed', () => {
    const { search } = renderSelect();

    fireEvent.change(screen.getByRole('combobox', { name: 'Articles' }), {
      target: { value: 'Wahl' },
    });

    expect(search).toHaveBeenCalledWith('Wahl');
  });
});
