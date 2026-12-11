import { render } from '@testing-library/react';
import {
  mockArticleTeaser,
  mockTeaserListBlock,
  renderWithProviders,
} from '@wepublish/mocks/website';
import { BuilderBlockStyleProps } from '@wepublish/website/builder';

import theme from '../theme';
import { zwoelfTenant } from '../zwoelf-tenant';
import { ZwoelfTeaserSlider } from './zwoelf-teaser-slider';

const slider = vi.hoisted(() => ({
  props: undefined as BuilderBlockStyleProps['TeaserSlider'] | undefined,
}));

// The slider itself (keen-slider) is the shared one: here only how zwoelf sets it up.
vi.mock('@wepublish/block-content/website', async importOriginal => ({
  ...(await importOriginal<object>()),
  TeaserSlider: (props: BuilderBlockStyleProps['TeaserSlider']) => {
    slider.props = props;
    return null;
  },
}));

const block = mockTeaserListBlock({
  blockStyle: 'Slider',
  title: 'Bisherige Ausgaben',
  teasers: [mockArticleTeaser({ title: 'ZWÖLF #116' })],
});

describe('ZwoelfTeaserSlider', () => {
  beforeEach(() => {
    slider.props = undefined;
  });

  // Centred with 2.3 covers on screen, the shared slider always shows a cut
  // cover on both sides.
  it('shows whole covers, the first one flush left', () => {
    render(
      <ZwoelfTeaserSlider
        {...(block as BuilderBlockStyleProps['TeaserSlider'])}
      />
    );

    expect(slider.props?.origin).toBe(0);
  });

  it('shows three covers on wider screens, like the grids next to it, and lets the next peek in on phones', () => {
    render(
      <ZwoelfTeaserSlider
        {...(block as BuilderBlockStyleProps['TeaserSlider'])}
      />
    );

    expect(slider.props?.slidesPerViewConfig).toEqual({
      xs: 1.2,
      sm: 2,
      md: 3,
      lg: 3,
      xl: 3,
    });
  });

  // The shared slider puts 32px between slides; the teaser grids around it
  // use their column gap.
  it('spaces the covers like the teaser grids next to it', () => {
    renderWithProviders(
      <ZwoelfTeaserSlider
        {...(block as BuilderBlockStyleProps['TeaserSlider'])}
      />,
      {
        tenant: zwoelfTenant,
      }
    );

    expect(slider.props?.slideGap).toBe(parseFloat(theme.spacing(2)));
  });

  it('hands the block on as it came', () => {
    render(
      <ZwoelfTeaserSlider
        {...(block as BuilderBlockStyleProps['TeaserSlider'])}
      />
    );

    expect(slider.props).toMatchObject({
      title: 'Bisherige Ausgaben',
      teasers: block.teasers,
    });
  });
});
