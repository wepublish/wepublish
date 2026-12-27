// @vitest-environment node
import { mockIFrameBlock } from '@wepublish/mocks/website';
import { renderToString } from 'react-dom/server';
import { IFrameBlock } from './iframe-block';

const PAYLOAD = '<img src=x onerror=alert(1)>';

const renderOnServer = (styleCustom: string) =>
  renderToString(<IFrameBlock {...mockIFrameBlock({ styleCustom })} />);

const withoutStyleElements = (html: string) =>
  html.split(/<style[\s\S]*?<\/style[^>]*>/i).join('');

describe('IFrameBlock on the server', () => {
  it.each([
    ['as it is', `content:"</style>${PAYLOAD}"`],
    ['in capitals', `content:"</STYLE >${PAYLOAD}"`],
    ['with a comment after <', `color:</**//style>${PAYLOAD}`],
    ['with a line comment after <', `color:<//\n/style>${PAYLOAD}`],
    ['with a space after <', `color:< /style>${PAYLOAD}`],
    ['with a line break after <', `color:<\n/style>${PAYLOAD}`],
    ['after a doubled <', `color:<</style>${PAYLOAD}`],
    ['next to -inline', `margin-inline-start:<-inline/style>${PAYLOAD}`],
    ['next to flex-', `alignxself:<flex-/style>${PAYLOAD}`],
    ['next to -grow', `flexxgrow:<-grow/style>${PAYLOAD}`],
    ['across a nested rule', `a<{1{}&/style>${PAYLOAD}{color:red}}`],
  ])(
    'keeps a closing style tag written %s inside the stylesheet',
    (_, styleCustom) => {
      const html = renderOnServer(styleCustom);

      expect(html).toContain('<style');
      expect(withoutStyleElements(html)).not.toContain('<img');
    }
  );

  it.each([
    '(width < 600px)',
    '(width<600px)',
    '(400px <= width)',
    '(400px < width <= 900px)',
    '(width < calc(100vw / 3))',
    '(aspect-ratio < 16/9)',
    '(16/9 <= aspect-ratio)',
  ])('keeps the range query %s', query => {
    expect(renderOnServer(`@media ${query} { height: 200px; }`)).toContain(
      `@media ${query}{`
    );
  });

  it('keeps a picture drawn in the style', () => {
    const html = renderOnServer(
      `background: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg'><rect/></svg>")`
    );

    expect(html).toContain(
      `url("data:image/svg+xml;utf8,\\3c svg xmlns='http://www.w3.org/2000/svg'>\\3c rect/>\\3c /svg>")`
    );
  });
});
