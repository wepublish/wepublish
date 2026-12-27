import { render, screen } from '@testing-library/react';

import { loginCodeRoute } from '../routes/account';
import { createLoginCodePage } from './login-code-page';

const navigate = vi.fn();
const params = vi.hoisted(() => ({ current: { code: 'ABCDE-FGHJK' } }));
const confirm = vi.hoisted(() => ({
  props: undefined as
    | {
        code: string;
        loginPath: string;
        onRedeemed: () => void;
        onStep: (step: 'totpRequired' | 'challenge') => void;
      }
    | undefined,
}));

vi.mock('@tanstack/react-router', async importOriginal => ({
  ...(await importOriginal<object>()),
  useNavigate: () => navigate,
  useParams: () => params.current,
}));

// The confirmation itself is the core's and has its own spec (through the
// Next page): here only what the TanStack page hands it.
vi.mock('../../lib/components/login-code/login-code-confirm', () => ({
  LoginCodeConfirm: (props: NonNullable<typeof confirm.props>) => {
    confirm.props = props;

    return <div data-testid="login-code-confirm" />;
  },
}));

beforeEach(() => {
  navigate.mockReset();
  confirm.props = undefined;
});

// Mail programs and their scanners open every link before the reader does.
// Opening the page must cost the code nothing and hand out no session: only
// the reader's click redeems it, in the browser.
describe('loginCodeRoute', () => {
  it('redeems nothing while the route loads', () => {
    const route = loginCodeRoute() as Record<string, unknown>;

    expect(route.loader).toBeUndefined();
    expect(route.beforeLoad).toBeUndefined();
  });
});

describe('createLoginCodePage', () => {
  it('asks the reader to confirm the code from the address', () => {
    const Page = createLoginCodePage({ loginPath: '/anmelden' });

    render(<Page />);

    expect(screen.getByTestId('login-code-confirm')).toBeTruthy();
    expect(confirm.props).toMatchObject({
      code: 'ABCDE-FGHJK',
      loginPath: '/anmelden',
    });
  });

  it('moves on to next once the code is redeemed', () => {
    const Page = createLoginCodePage({ next: '/welcome?src=purl' });

    render(<Page />);
    confirm.props?.onRedeemed();

    expect(navigate).toHaveBeenCalledWith({
      href: '/welcome?src=purl',
      replace: true,
    });
  });

  it.each([
    ['totpRequired', '/login?loginCode=ABCDE-FGHJK&totpRequired=1'],
    ['challenge', '/login?loginCode=ABCDE-FGHJK&challenge=1'],
  ] as const)(
    'finishes a code that needs %s on the login form',
    (step, href) => {
      const Page = createLoginCodePage();

      render(<Page />);
      confirm.props?.onStep(step);

      expect(navigate).toHaveBeenCalledWith({ href, replace: true });
    }
  );
});
