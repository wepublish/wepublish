import { render, screen } from '@testing-library/react';
import { withErrorSnackbar } from './with-error-toast';

const Page = withErrorSnackbar(() => <main>Profil</main>);

const renderAt = (search: string) => {
  window.history.replaceState(null, '', `/profile${search}`);
  render(<Page />);
};

describe('withErrorSnackbar', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('shows the error from the url', async () => {
    renderAt('?error=Card%20declined');

    expect(await screen.findByRole('alert')).toHaveTextContent('Card declined');
  });

  it('shows an info from the url as an info', async () => {
    renderAt('?info=Danke%20f%C3%BCr%20dein%20Geschenk!');

    const alert = await screen.findByRole('alert');

    expect(alert).toHaveTextContent('Danke für dein Geschenk!');
    expect(alert).toHaveClass('MuiAlert-colorInfo');
  });

  it('shows nothing without either', () => {
    renderAt('');

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
