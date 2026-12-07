import { screen } from '@testing-library/react';
import { mockTitleBlock, renderWithProviders } from '@wepublish/mocks/website';

import { wepublishSiteTenant } from '../wepublish-site-tenant';
import { WepTitleBlock } from './wep-title-block';

const renderTitle = (block = mockTitleBlock()) =>
  renderWithProviders(<WepTitleBlock {...block} />, {
    tenant: wepublishSiteTenant,
  });

// The test screen (1024px) gets the md sizes
describe('WepTitleBlock', () => {
  it('leaves room below the navbar', () => {
    renderTitle(mockTitleBlock({ title: 'Über uns' }));

    const block = screen.getByRole('heading', { level: 1, name: 'Über uns' })
      .parentElement as HTMLElement;

    expect(getComputedStyle(block).paddingTop).toBe('60px');
  });

  it('sets the title as the heading of the page, without margin', () => {
    renderTitle(mockTitleBlock({ title: 'Über uns' }));

    const title = screen.getByRole('heading', { level: 1, name: 'Über uns' });

    expect(title).toHaveClass('MuiTypography-h1');
    expect(getComputedStyle(title).marginTop).toBe('0px');
    expect(getComputedStyle(title).marginBottom).toBe('0px');
  });

  it('shows the pre-title as a paragraph above the title', () => {
    renderTitle(
      mockTitleBlock({ preTitle: 'We.Publish Foundation', title: 'Über uns' })
    );

    const preTitle = screen.getByText('We.Publish Foundation');

    expect(preTitle.tagName).toBe('P');
    expect(getComputedStyle(preTitle).marginBottom).toBe('20px');
    expect(
      preTitle.compareDocumentPosition(
        screen.getByRole('heading', { level: 1 })
      ) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('shows the lead as a paragraph 40px below the title', () => {
    renderTitle(mockTitleBlock({ lead: 'Wir fördern die Medienvielfalt.' }));

    const lead = screen.getByText('Wir fördern die Medienvielfalt.');

    expect(lead.tagName).toBe('P');
    expect(lead).toHaveClass('MuiTypography-subtitle1');
    expect(getComputedStyle(lead).marginTop).toBe('40px');
  });

  // On large screens the page grows, the lead keeps its desktop width
  it('keeps the lead as wide as on desktop, left-aligned', () => {
    const { breakpoints, layout } = wepublishSiteTenant.createTheme();
    renderTitle(mockTitleBlock({ lead: 'Wir fördern die Medienvielfalt.' }));

    const lead = screen.getByText('Wir fördern die Medienvielfalt.');

    expect(getComputedStyle(lead).maxWidth).toBe(
      `calc(${breakpoints.values.lg}px * ${layout.columns.intro})`
    );
    expect(getComputedStyle(lead).marginLeft).toBe('0px');
  });

  it('leaves out an empty pre-title and lead', () => {
    renderTitle(
      mockTitleBlock({ preTitle: null, title: 'Über uns', lead: null })
    );

    const block = screen.getByRole('heading', { level: 1 })
      .parentElement as HTMLElement;

    expect(block.children).toHaveLength(1);
  });
});
