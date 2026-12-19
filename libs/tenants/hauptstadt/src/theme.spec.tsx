import { Button, ButtonProps } from '@mui/material';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@wepublish/mocks/website';

import { hauptstadtTenant } from './hauptstadt-tenant';
import theme from './theme';

const renderButton = (props: ButtonProps = {}) => {
  renderWithProviders(
    <Button
      disableRipple
      {...props}
    >
      Abonnieren
    </Button>,
    { tenant: hauptstadtTenant }
  );

  return screen.getByRole('button', { name: 'Abonnieren' });
};

describe('hauptstadt button theme', () => {
  it('gives large contained buttons a transparent border like production', () => {
    expect(renderButton({ variant: 'contained' })).toHaveStyle({
      border: '1px solid transparent',
    });
  });

  it('colours primary text buttons', () => {
    expect(renderButton()).toHaveStyle({ color: '#587072' });
  });

  it('draws primary outlined buttons in the dark primary colour', () => {
    expect(renderButton({ variant: 'outlined' })).toHaveStyle({
      color: theme.palette.primary.dark,
      borderColor: theme.palette.primary.dark,
    });
  });

  it('colours secondary outlined buttons', () => {
    expect(
      renderButton({ variant: 'outlined', color: 'secondary' })
    ).toHaveStyle({ color: theme.palette.secondary.main });
  });
});
