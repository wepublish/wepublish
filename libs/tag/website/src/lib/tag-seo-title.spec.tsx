import {
  mockTag,
  renderWithProviders,
  TestHead,
} from '@wepublish/mocks/website';
import { WebsiteBuilderProvider } from '@wepublish/website/builder';
import { renderToString } from 'react-dom/server';

import { getTagSEO, TagSEO } from './tag-seo';

const documentTitle = () => document.querySelector('title')?.textContent;

describe('TagSEO', () => {
  it('titles the page "<tag> — <site>" by default', () => {
    renderWithProviders(<TagSEO tag={mockTag({ tag: 'solar' })} />, {
      builder: { meta: { siteTitle: 'Site' } },
    });

    expect(documentTitle()).toBe('solar — Site');
  });

  it('uses the title a tenant passes in', () => {
    renderWithProviders(
      <TagSEO
        tag={mockTag({ tag: 'solar' })}
        title="Site - Thema «Solar»"
      />,
      { builder: { meta: { siteTitle: 'Site' } } }
    );

    expect(documentTitle()).toBe('Site - Thema «Solar»');
  });

  it('keeps a closing script tag in the tag inside the JSON-LD', () => {
    const tag = mockTag({ tag: '</script><img src=x onerror=alert(1)>' });

    const html = renderToString(
      <WebsiteBuilderProvider
        Head={TestHead}
        meta={{ siteTitle: 'Site' }}
      >
        <TagSEO tag={tag} />
      </WebsiteBuilderProvider>
    );
    const [, jsonLd] =
      html.match(/<script type="application\/ld\+json">(.*?)<\/script>/) ?? [];

    expect(JSON.parse(jsonLd)).toEqual(getTagSEO(tag).schema);
  });
});
