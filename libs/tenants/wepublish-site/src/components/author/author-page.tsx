import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';
import {
  FullAuthorFragment,
  SlimArticleFragment,
} from '@wepublish/website/api';
import {
  Button,
  Image,
  Link,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import { useTranslation } from 'react-i18next';

import { BlockHeader } from '../block-header';
import { LatestNewsArticles, NewsCard } from '../latest-news/latest-news';
import {
  BlockSection,
  PageLayout,
  PaginationBar,
  responsiveSpace,
} from '../layout';

export const articlesPerPage = 9;

// Figma "Person": the portrait is at most 361px wide
const portraitMaxWidth = 361;

export const isMailto = (url: string) => url.startsWith('mailto:');

/**
 * The portrait on the left, the text on the right (361 and 752 of the 1273px
 * of the design). Without a portrait only the column of the text.
 */
export const AuthorProfile = styled('div', {
  // Emotion only renders another element (`as`) when it does not forward it
  shouldForwardProp: prop => prop !== 'hasPortrait' && prop !== 'as',
})<{ hasPortrait: boolean }>(({ theme, hasPortrait }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gap: theme.spacing(4),

  ...(hasPortrait && {
    [theme.breakpoints.up('sm')]: {
      gridTemplateColumns: 'minmax(0, 361fr) minmax(0, 752fr)',
      alignItems: 'start',
      gap: theme.spacing(3.75),
    },
  }),

  [theme.breakpoints.up('md')]: {
    width: `calc(100% * ${hasPortrait ? theme.layout.columns.intro : theme.layout.columns.text})`,
  },
}));

export const AuthorPortrait = styled(Image)`
  width: 100%;
  max-width: ${portraitMaxWidth}px;
  aspect-ratio: 361 / 486;
  object-fit: cover;
`;

export const AuthorAbout = styled('div')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(3.75)};
`;

export const AuthorBio = styled('div')`
  ${({ theme }) => theme.typography.body1 as CSSObject}

  // The paragraphs of the rich text (rendered by the rich text library) one
  // line apart instead of with their gutter
  & p {
    margin: 0;
  }

  & p + p {
    margin-top: 1em;
  }
`;

export const ProfileLinkList = styled('div')`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing(2.5)};
`;

export const ProfileLinkButton = styled(Button)`
  max-width: 100%;
`;

/** The label of a button that is cut off with an ellipsis where it is too long */
export const ButtonLabel = styled('span')`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

/**
 * Links of a person (LinkedIn, website, e-mail) as buttons labelled with their
 * title. Links open in a new tab, e-mail links not.
 */
export const ProfileLinks = ({
  links,
}: {
  links: { label: string; url: string }[];
}) => {
  if (!links.length) {
    return null;
  }

  return (
    <ProfileLinkList>
      {links.map(({ label, url }) => (
        <ProfileLinkButton
          key={url}
          variant="tertiary"
          disableRipple
          LinkComponent={Link}
          href={url}
          target={isMailto(url) ? undefined : '_blank'}
        >
          <ButtonLabel>{label}</ButtonLabel>
        </ProfileLinkButton>
      ))}
    </ProfileLinkList>
  );
};

export const AuthorArticles = styled(BlockSection)(({ theme }) =>
  responsiveSpace(theme, 'marginTop', { xs: 5, md: 7.5, lg: 15 })
);

/**
 * The page of a person: the job title and the name, the portrait with the bio
 * and the links, below the articles of the person in the current language.
 */
export const WepAuthorPage = ({
  author,
  articles,
  articleCount,
  page = 1,
  onPageChange,
}: {
  author: FullAuthorFragment;
  /** The articles of this page in the current language */
  articles: SlimArticleFragment[];
  /** All articles in the current language, for the number of pages */
  articleCount: number;
  page?: number;
  onPageChange: (page: number) => void;
}) => {
  const { t } = useTranslation();
  const {
    blocks: { Title },
    elements: { Pagination },
    richtext: { RenderRichtext },
  } = useWebsiteBuilder();

  const pageCount = Math.ceil(articleCount / articlesPerPage);

  return (
    <PageLayout gap="section">
      <Title
        __typename="TitleBlock"
        blockStyle={null}
        preTitle={author.jobTitle}
        title={author.name}
        lead={null}
      />

      <AuthorProfile hasPortrait={!!author.image}>
        {author.image && (
          <AuthorPortrait
            image={author.image}
            fetchPriority="high"
          />
        )}

        <AuthorAbout>
          {author.bio && (
            <AuthorBio>
              <RenderRichtext document={author.bio} />
            </AuthorBio>
          )}

          <ProfileLinks
            links={(author.links ?? []).map(({ title, url }) => ({
              label: title,
              url,
            }))}
          />
        </AuthorAbout>
      </AuthorProfile>

      {articles.length > 0 && (
        <AuthorArticles>
          <BlockHeader title={t('author.articlesBy', { name: author.name })} />

          <LatestNewsArticles>
            {articles.map(article => (
              <NewsCard
                key={article.id}
                size="large"
                href={article.url}
                image={article.latest.image}
                title={article.latest.title}
                authors={
                  article.latest.hideAuthor ?
                    []
                  : article.latest.authors.map(({ author }) => author.name)
                }
                date={article.publishedAt}
              />
            ))}
          </LatestNewsArticles>

          {pageCount > 1 && (
            <PaginationBar>
              <Pagination
                page={page}
                count={pageCount}
                onChange={(_, value) => onPageChange(value)}
              />
            </PaginationBar>
          )}
        </AuthorArticles>
      )}
    </PageLayout>
  );
};
