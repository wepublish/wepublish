import type { NewsArticle, WithContext } from 'schema-dts';
import {
  isImageBlock,
  isRichTextBlock,
  isTitleBlock,
} from '@wepublish/block-content/website';
import { firstParagraphToPlaintext, toPlaintext } from '@wepublish/richtext';
import { serializeJsonLd, stripQueryAndHash } from '@wepublish/utils';
import {
  FullArticleRevisionFragment,
  FullBlockFragment,
  FullImageFragment,
  SlimArticleFragment,
  SlimArticleRevisionFragment,
} from '@wepublish/website/api';
import {
  BuilderArticleSEOProps,
  useWebsiteBuilder,
  seoImageObject,
} from '@wepublish/website/builder';
import { Fragment, useMemo } from 'react';

export type ArticleSEOInput = Pick<
  SlimArticleFragment,
  'url' | 'slug' | 'hidden' | 'publishedAt' | 'tags'
> & {
  latest: Pick<
    SlimArticleRevisionFragment,
    'title' | 'lead' | 'publishedAt' | 'authors' | 'image'
  > &
    Partial<
      Pick<
        FullArticleRevisionFragment,
        | 'seoTitle'
        | 'seoDescription'
        | 'socialMediaTitle'
        | 'socialMediaDescription'
        | 'canonicalUrl'
        | 'socialMediaImage'
      >
    > & {
      blocks?: ReadonlyArray<Partial<Pick<FullBlockFragment, '__typename'>>>;
    };
};

export const getArticleSEO = (article: ArticleSEOInput) => {
  const firstTitle = article.latest.blocks?.find(block => isTitleBlock(block));
  const firstRichText = article.latest.blocks?.find(block =>
    isRichTextBlock(block)
  );
  const firstImageBlock = article.latest.blocks?.find(block =>
    isImageBlock(block)
  );

  const articleBody = article.latest.blocks
    ?.filter(block => isRichTextBlock(block))
    .reduce((body, richText) => {
      const text = toPlaintext(richText.richText?.content);

      if (text) {
        body.push(text);
      }

      return body;
    }, [] as string[])
    .join('\n');

  const socialMediaDescription =
    article.latest.socialMediaDescription ||
    article.latest.seoDescription ||
    article.latest.lead ||
    firstParagraphToPlaintext(firstRichText?.richText?.content ?? []);
  const description =
    article.latest.seoDescription ||
    article.latest.lead ||
    firstParagraphToPlaintext(firstRichText?.richText?.content ?? []);

  const image = (article.latest.socialMediaImage ??
    article.latest.image ??
    firstImageBlock?.image) as FullImageFragment | undefined;
  const title =
    article.latest.seoTitle ||
    article.latest.title ||
    firstTitle?.title ||
    article.latest.socialMediaTitle;
  const socialMediaTitle =
    article.latest.socialMediaTitle ||
    article.latest.seoTitle ||
    article.latest.title ||
    firstTitle?.title;
  const headline = firstTitle?.title || article.latest.title;
  const url = article.latest.canonicalUrl || stripQueryAndHash(article.url);

  const schemaAuthors = article.latest.authors.map(({ author }) => ({
    '@type': 'Person' as const,
    image:
      (author.image as unknown as FullImageFragment)?.s ??
      author.image?.url ??
      undefined,
    jobTitle: author.jobTitle ?? undefined,
    name: author.name,
    url: author.url,
  }));

  return {
    type: 'article',
    title,
    socialMediaTitle,
    description,
    socialMediaDescription,
    url,
    image,
    tags: article.tags,
    updatedAt: article.latest.publishedAt,
    publishedAt: article.publishedAt,
    authors: article.latest.authors.map(({ author }) => author),
    schema: {
      '@context': 'https://schema.org',
      '@type': 'NewsArticle',
      articleBody,
      keywords: article.tags.map(({ tag }) => tag).join(','),
      image: seoImageObject(image),
      description,
      author: schemaAuthors,
      datePublished: article.publishedAt ?? undefined,
      dateModified: article.latest.publishedAt ?? undefined,
      mainEntityOfPage: { '@type': 'WebPage', '@id': url },
      name: title ?? undefined,
      headline: headline ?? undefined,
      identifier: article.slug ?? undefined,
      url,
    } satisfies WithContext<NewsArticle>,
    noIndex: !!article.hidden,
  };
};

export const ArticleSEO = ({ article }: BuilderArticleSEOProps) => {
  const { meta, Head } = useWebsiteBuilder();
  const seo = useMemo(() => getArticleSEO(article), [article]);

  const title = `${seo.title ? `${seo.title} —` : ``} ${meta.siteTitle}`;

  return (
    <Head>
      <title key="title">{title}</title>

      <meta
        key={'og:type'}
        property="og:type"
        content={seo.type}
      />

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
        href={seo.url}
      />

      {seo.image && (
        <>
          <meta
            key={'og:image:xl'}
            property="og:image"
            content={seo.image.xl ?? ''}
          />
          <meta
            key={'og:image:width:xl'}
            property="og:image:width"
            content="1200"
          />

          <meta
            key={'og:image:m'}
            property="og:image"
            content={seo.image.m ?? ''}
          />
          <meta
            key={'og:image:width:m'}
            property="og:image:width"
            content="800"
          />

          <meta
            key={'og:image:s'}
            property="og:image"
            content={seo.image.s ?? ''}
          />
          <meta
            key={'og:image:width:s'}
            property="og:image:width"
            content="500"
          />

          <meta
            key={'og:image:xs'}
            property="og:image"
            content={seo.image.xs ?? ''}
          />
          <meta
            key={'og:image:width:xs'}
            property="og:image:width"
            content="300"
          />

          <meta
            key={'og:image:xxs'}
            property="og:image"
            content={seo.image.xxs ?? ''}
          />
          <meta
            key={'og:image:width:xxs'}
            property="og:image:width"
            content="200"
          />

          <meta
            key={'og:image:l'}
            property="og:image"
            content={seo.image.l ?? ''}
          />
          <meta
            key={'og:image:width:l'}
            property="og:image:width"
            content="1000"
          />
        </>
      )}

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

      {seo.publishedAt && (
        <meta
          key={`og:article:published_time`}
          property="og:article:published_time"
          content={seo.publishedAt}
        />
      )}

      {seo.updatedAt && (
        <>
          <meta
            key={`og:article:modified_time`}
            property="og:article:modified_time"
            content={seo.updatedAt}
          />

          <meta
            key={`og:updated_time`}
            property="og:updated_time"
            content={seo.updatedAt}
          />
        </>
      )}

      {seo.authors.map(author => (
        <Fragment key={author.id}>
          <meta
            key={`author:${author.id}`}
            name="author"
            content={author.name}
          />

          <meta
            key={`og:article:author:username:${author.id}`}
            property="og:article:author:username"
            content={author.name}
          />
        </Fragment>
      ))}

      {seo.tags.map(tag => (
        <meta
          key={`og:article:tag:${tag.id}`}
          property="og:article:tag"
          content={tag.tag ?? ''}
        />
      ))}

      {seo.noIndex && (
        <meta
          key={`robots`}
          name="robots"
          content="noindex"
        />
      )}

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(seo.schema) }}
      />
    </Head>
  );
};
