import { screen } from '@testing-library/react';
import {
  mockBreakBlock,
  mockImage,
  renderWithProviders,
} from '@wepublish/mocks/website';
import {
  FullBreakBlockFragment,
  FullImageFragment,
} from '@wepublish/website/api';
import { BuilderBreakBlockProps } from '@wepublish/website/builder';
import { ComponentType, ReactElement } from 'react';

import { wepublishSiteTenant } from '../../wepublish-site-tenant';
import { WepBlockStyles } from '../block-styles/wep-block-styles';
import { Feature } from '../feature/feature';
import { Hero } from '../hero/hero';
import { AttentionCatcher } from './attention-catcher';
import { WepBreakBlock } from './wep-break-block';

const theme = wepublishSiteTenant.createTheme();

const paragraphs = (...texts: string[]) =>
  ({
    type: 'doc',
    content: texts.map(text => ({
      type: 'paragraph',
      content: [{ type: 'text', text }],
    })),
  }) as FullBreakBlockFragment['richText'];

const breakBlock = (
  overrides: Partial<FullBreakBlockFragment> = {}
): FullBreakBlockFragment =>
  mockBreakBlock({
    text: 'Werde Teil von We.Publish',
    richText: paragraphs('Erster Absatz', 'Zweiter Absatz'),
    hideButton: false,
    linkText: 'Mehr erfahren',
    linkURL: '/mehr',
    linkTarget: null,
    image: null,
    ...overrides,
  });

const render = (ui: ReactElement) =>
  renderWithProviders(ui, { tenant: wepublishSiteTenant });

// The paragraph gutter of the rich text between the paragraphs, none after the last
const expectRichTextParagraphs = () => {
  const first = getComputedStyle(screen.getByText('Erster Absatz'));
  const last = getComputedStyle(screen.getByText('Zweiter Absatz'));

  expect(first.marginTop).toBe('0px');
  expect(first.marginBottom).toBe(theme.spacing(3));
  expect(last.marginTop).toBe('0px');
  expect(last.marginBottom).toBe('0px');
};

// The test viewport is 1024px wide: the md sizes of the design
describe('break blocks', () => {
  it.each<[string, ComponentType<BuilderBreakBlockProps>, string | null]>([
    ['hero', Hero, WepBlockStyles.Hero],
    ['attention catcher', AttentionCatcher, WepBlockStyles.AttentionCatcher],
    ['break block without style', WepBreakBlock, null],
    ['feature', Feature, WepBlockStyles.Feature],
  ])('links the button of the %s as a primary button', (_, Block, style) => {
    render(<Block {...breakBlock({ blockStyle: style })} />);

    expect(screen.getByRole('link', { name: 'Mehr erfahren' })).toHaveClass(
      'MuiButton-primary'
    );
  });

  describe('attention catcher', () => {
    it('shows every paragraph of the text, spaced like rich text', () => {
      render(
        <AttentionCatcher
          {...breakBlock({ blockStyle: WepBlockStyles.AttentionCatcher })}
        />
      );

      expectRichTextParagraphs();
    });

    it('paints the rose style in the rose of the theme, with the corners of a card', () => {
      render(
        <AttentionCatcher
          {...breakBlock({ blockStyle: WepBlockStyles.AttentionCatcherRose })}
        />
      );

      const box = screen
        .getByRole('heading', { name: 'Werde Teil von We.Publish' })
        .closest('section') as HTMLElement;

      expect(getComputedStyle(box).backgroundColor).toBe(
        theme.palette.rose.main
      );
      expect(getComputedStyle(box).borderRadius).toBe(
        `${theme.layout.radius.card}px`
      );
    });
  });

  describe('break block without style', () => {
    it('shows every paragraph of the text, spaced like rich text', () => {
      render(<WepBreakBlock {...breakBlock()} />);

      expectRichTextParagraphs();
    });
  });

  describe('hero', () => {
    it('gives the navbar the colour of the hero', () => {
      render(<Hero {...breakBlock({ blockStyle: WepBlockStyles.Hero })} />);

      expect(document.head.innerHTML).toContain(
        `--navbar-surface:${theme.palette.primary.main}`
      );
    });

    it('sets the text as the page heading', () => {
      render(<Hero {...breakBlock({ blockStyle: WepBlockStyles.Hero })} />);

      expect(
        screen.getByRole('heading', {
          level: 1,
          name: 'Werde Teil von We.Publish',
        })
      ).toHaveClass('MuiTypography-h1');
    });
  });

  describe('feature', () => {
    const feature = (image: FullImageFragment | null) =>
      breakBlock({
        blockStyle: WepBlockStyles.Feature,
        richText: paragraphs('Ein Absatz', '#Publizieren #Newsletter'),
        image,
      });

    it('puts the image on the right when asked to', () => {
      render(
        <Feature
          {...feature(mockImage({ title: 'Editor' }))}
          imageRight
        />
      );

      expect(
        getComputedStyle(screen.getByRole('img', { name: 'Editor' })).order
      ).toBe('1');
    });

    it('puts the image on the left by default', () => {
      render(<Feature {...feature(mockImage({ title: 'Editor' }))} />);

      expect(
        getComputedStyle(screen.getByRole('img', { name: 'Editor' })).order
      ).not.toBe('1');
    });

    it('sets a feature without image in the text column of the page', () => {
      render(<Feature {...feature(null)} />);

      const section = screen
        .getByRole('heading', { name: 'Werde Teil von We.Publish' })
        .closest('section') as HTMLElement;

      expect(getComputedStyle(section).maxWidth).toContain(
        `${theme.layout.columns.text}`
      );
    });

    it('rounds the tags like a pill', () => {
      render(<Feature {...feature(null)} />);

      expect(
        getComputedStyle(screen.getByText('Publizieren')).borderRadius
      ).toBe(`${theme.layout.radius.pill}px`);
    });
  });
});
