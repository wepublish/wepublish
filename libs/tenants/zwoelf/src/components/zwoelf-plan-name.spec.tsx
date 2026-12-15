import { render, screen } from '@testing-library/react';
import { renderWithProviders } from '@wepublish/mocks/website';

import theme from '../theme';
import { zwoelfTenant } from '../zwoelf-tenant';
import { ZwoelfPlanName } from './zwoelf-plan-name';

const cssRules = () =>
  [...document.querySelectorAll('style')]
    .map(style => style.textContent ?? '')
    .join('\n');

/** What the element's own classes get from md up (jsdom does not apply media queries). */
const desktopRule = (element: HTMLElement) => {
  const desktop = theme.breakpoints.up('md');
  const rules = cssRules();
  return [...element.classList]
    .map(name => {
      const at = rules.indexOf(`${desktop}{.${name}{`);
      return at < 0 ? '' : rules.slice(at, rules.indexOf('}', at));
    })
    .join(' ');
};

describe('ZwoelfPlanName', () => {
  // On desktop the cards sit side by side and «Nummer ZWÖLF» gets a line of
  // its own; on phones the full-width card keeps the name on one line.
  it("splits «Nummer ZWÖLF - Fankurve» into the prefix, the dash and the plan's own name", () => {
    const { container } = renderWithProviders(
      <ZwoelfPlanName name="Nummer ZWÖLF - Fankurve" />,
      {
        tenant: zwoelfTenant,
      }
    );

    expect(screen.getByText('Nummer ZWÖLF')).toBeInTheDocument();
    expect(screen.getByText('Fankurve')).toBeInTheDocument();
    expect(container.textContent).toBe('Nummer ZWÖLF - Fankurve');
  });

  it('puts the prefix on its own line and drops the dash from md up', () => {
    renderWithProviders(<ZwoelfPlanName name="Nummer ZWÖLF - Fankurve" />, {
      tenant: zwoelfTenant,
    });

    expect(desktopRule(screen.getByText('Nummer ZWÖLF'))).toMatch(
      /display:\s*block/
    );
    expect(
      desktopRule(screen.getByText('-', { exact: false, selector: 'span' }))
    ).toMatch(/display:\s*none/);
  });

  it('leaves a name without « - » as it is', () => {
    const { container } = render(<ZwoelfPlanName name="Basic" />);

    expect(container.textContent).toBe('Basic');
    expect(container.querySelectorAll('span')).toHaveLength(0);
  });

  it('splits at the first « - » only', () => {
    const { container } = renderWithProviders(
      <ZwoelfPlanName name="Nummer ZWÖLF - Fan - Kurve" />,
      {
        tenant: zwoelfTenant,
      }
    );

    expect(screen.getByText('Fan - Kurve')).toBeInTheDocument();
    expect(container.textContent).toBe('Nummer ZWÖLF - Fan - Kurve');
  });
});
