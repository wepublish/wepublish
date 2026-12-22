import type { WebPage, WithContext } from 'schema-dts';
import { toPlaintext } from '@wepublish/richtext';
import { serializeJsonLd, stripQueryAndHash } from '@wepublish/utils';
import { FullTagFragment } from '@wepublish/website/api';
import {
  BuilderTagSEOProps,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import { useMemo } from 'react';

export const getTagSEO = (tag: FullTagFragment) => {
  const tagBody = toPlaintext(tag.description?.content ?? []);
  const description = tagBody;

  const title = tag.tag;
  const url = stripQueryAndHash(tag.url);

  return {
    title,
    socialMediaTitle: title,
    description,
    socialMediaDescription: description,
    url,
    image: undefined,
    schema: {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      description,
      name: title ?? undefined,
      headline: title ?? undefined,
      identifier: tag.id,
      url,
    } satisfies WithContext<WebPage>,
  };
};

export const TagSEO = ({
  tag,
  title: customTitle,
  canonicalUrl,
}: BuilderTagSEOProps) => {
  const { meta, Head } = useWebsiteBuilder();
  const seo = useMemo(() => getTagSEO(tag), [tag]);

  const title =
    customTitle ?? `${seo.title ? `${seo.title} —` : ``} ${meta.siteTitle}`;

  return (
    <Head>
      <title key="title">{title}</title>
      {seo.socialMediaTitle && (
        <meta
          key={'og:title'}
          property="og:title"
          content={seo.socialMediaTitle}
        />
      )}
      {seo.socialMediaDescription && (
        <meta
          key={'og:description'}
          property="og:description"
          content={seo.socialMediaDescription}
        />
      )}
      {seo.description && (
        <meta
          key={'description'}
          name="description"
          content={seo.description}
        />
      )}
      <meta
        key={'og:url'}
        property="og:url"
        content={seo.url}
      />
      <link
        key={'canonical'}
        rel="canonical"
        href={canonicalUrl ?? seo.url}
      />
      <meta
        key={'twitter:card'}
        name="twitter:card"
        content="summary_large_image"
      />
      <meta
        key={'max-image-preview'}
        name="robots"
        content="max-image-preview:large"
      />

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(seo.schema) }}
      />
    </Head>
  );
};
