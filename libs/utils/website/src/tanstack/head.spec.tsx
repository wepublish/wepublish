import { render } from '@testing-library/react';

import { Head } from './head';

/**
 * The route `head()` already puts the JSON-LD into `<head>` (see
 * `routes/json-ld.ts`). React does not hoist an inline `<script>`, so the copy
 * the SEO components render through `Head` would otherwise stay in the body:
 * a duplicate, and a stray child that paywall selectors count as a block.
 */
describe('Head', () => {
  it('drops the JSON-LD script the SEO components render', () => {
    const { container } = render(
      <div>
        <Head>
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: '{}' }}
          />
        </Head>
      </div>
    );

    expect(
      container.querySelector('script[type="application/ld+json"]')
    ).toBeNull();
  });

  it('keeps other children', () => {
    render(
      <Head>
        <meta
          name="description"
          content="A description"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: '{}' }}
        />
      </Head>
    );

    expect(document.querySelector('meta[name="description"]')).toHaveAttribute(
      'content',
      'A description'
    );
  });
});
