import { RichtextMarks } from '@wepublish/richtext';
import { render, screen } from '@testing-library/react';

import { ReflektRenderLeaf } from './reflekt-render-leaf';

describe('ReflektRenderLeaf', () => {
  it('takes only looks of letters from a text style, so that text cannot cover the page', () => {
    render(
      <ReflektRenderLeaf
        mark={
          {
            type: 'textStyle',
            attrs: { color: 'red', position: 'fixed', inset: 0, zIndex: 99999 },
          } as RichtextMarks
        }
      >
        Farbig
      </ReflektRenderLeaf>
    );

    expect(screen.getByText('Farbig').getAttribute('style')).toBe(
      'color: red;'
    );
  });
});
