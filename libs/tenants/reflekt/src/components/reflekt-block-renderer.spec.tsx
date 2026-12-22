import {
  mockBlockWithAlignment,
  mockFlexBlock,
  mockImageGalleryBlock,
  mockTitleBlock,
  renderWithProviders,
} from '@wepublish/mocks/website';
import { BuilderBlockRendererProps } from '@wepublish/website/builder';

import { ReflektBlockStyles } from './block-styles/reflekt-block-styles';
import {
  pageBlockLayout,
  ReflektBlockRenderer,
} from './reflekt-block-renderer';
import theme from '../theme';

const layoutOf = (blockStyle: string) =>
  pageBlockLayout(mockImageGalleryBlock({ blockStyle }))?.styles ?? '';

describe('pageBlockLayout', () => {
  it('gives a slim image slider the full width on mobile and the 12 column grid on desktop', () => {
    const layout = layoutOf(ReflektBlockStyles.SliderSlim);

    expect(layout).toContain(theme.breakpoints.down('md'));
    expect(layout).toContain(theme.breakpoints.up('md'));
    expect(layout.replace(/\s/g, '')).toContain('grid-column:3/13');
  });

  it('keeps a full image slider out of the 12 column grid', () => {
    const layout = layoutOf('Slider');

    expect(layout).toContain(theme.breakpoints.down('md'));
    expect(layout).not.toContain(theme.breakpoints.up('md'));
  });
});

describe('ReflektBlockRenderer', () => {
  it('tells the blocks nested in a fullsize image flex block which type of content they are on', () => {
    const Renderer = vi.fn((_: BuilderBlockRendererProps) => null);

    renderWithProviders(
      <ReflektBlockRenderer
        block={mockFlexBlock({
          blockStyle: ReflektBlockStyles.FlexBlockFullsizeImage,
          blocks: [
            mockBlockWithAlignment({
              block: mockTitleBlock({ title: 'Nested' }),
            }),
          ],
        })}
        type="Article"
        level={1}
        index={0}
        count={1}
      />,
      { builder: { blocks: { Renderer } } }
    );

    expect(Renderer).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'Article', level: 2 }),
      undefined
    );
  });
});
