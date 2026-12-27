// @vitest-environment node
import { RichtextElements } from '@wepublish/richtext';
import { WebsiteBuilderProvider } from '@wepublish/website/builder';
import { renderToString } from 'react-dom/server';

import { RenderElement } from './render-element';
import { RenderLeaf } from './render-leaf';

const renderOnServer = (attrs?: Record<string, unknown>) =>
  renderToString(
    <WebsiteBuilderProvider>
      <RenderElement element={{ type: 'image', attrs } as RichtextElements} />
    </WebsiteBuilderProvider>
  ).replace(/^<link [^>]*>/, '');

describe('RenderElement on the server', () => {
  it('renders an image with its source, title and alternative text', () => {
    expect(
      renderOnServer({
        src: 'https://a.test/a.png',
        title: 'Sea',
        alt: 'Waves',
      })
    ).toBe('<img src="https://a.test/a.png" alt="Waves" title="Sea"/>');
  });

  it('passes nothing else on from a stored image', () => {
    expect(
      renderOnServer({
        src: 'a.png',
        srcSet: 'https://tracker.test/b.png 2x',
        className: 'overlay',
        css: { content: '"</style><img src=x onerror=alert(1)>"' },
      })
    ).toBe('<img src="a.png"/>');
  });

  it('keeps the page working when a stored table has no attributes', () => {
    const cell = (type: string, text: string) => ({
      type,
      content: [{ type: 'text', text }],
    });

    expect(
      renderToString(
        <WebsiteBuilderProvider
          richtext={{ RenderElement, RenderLeaf } as never}
        >
          <RenderElement
            element={
              {
                type: 'table',
                content: [
                  { type: 'tableRow', content: [cell('tableHeader', 'Jahr')] },
                  { type: 'tableRow', content: [cell('tableCell', '2025')] },
                ],
              } as RichtextElements
            }
          />
        </WebsiteBuilderProvider>
      )
    ).toMatch(/<th[^>]*>Jahr<\/th>.*<td[^>]*>2025<\/td>/);
  });

  it('keeps the page working when a stored image has no attributes', () => {
    expect(renderOnServer()).toBe('<img/>');
  });
});
