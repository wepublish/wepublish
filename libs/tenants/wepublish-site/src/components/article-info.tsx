import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';
import { selectArticleAuthors } from '@wepublish/article/website';
import { useShare } from '@wepublish/ui';
import { FullArticleFragment } from '@wepublish/website/api';
import { Link, useWebsiteBuilder } from '@wepublish/website/builder';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { MdOutlineShortcut } from 'react-icons/md';

export const ArticleInfoRow = styled('div')`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(2, 7.5)};
`;

export const ArticleByline = styled('p')`
  ${({ theme }) => theme.typography.body1 as CSSObject}
  margin: 0;
`;

export const ArticleShareButton = styled('button')`
  ${({ theme }) => theme.typography.caption as CSSObject}
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(1.25)};
  padding: 0;
  border: none;
  background: none;
  color: inherit;
  cursor: pointer;
`;

export const ArticleShareIcon = styled(MdOutlineShortcut)`
  font-size: ${({ theme }) => theme.spacing(3.375)};
`;

/**
 * Below the intro of an article: "von <authors>, <date>", the authors linked
 * to their page, and a button to share the article.
 */
export const ArticleInfo = ({
  article,
}: {
  article: Pick<FullArticleFragment, 'latest' | 'publishedAt' | 'url'>;
}) => {
  const { t } = useTranslation();
  const authors = selectArticleAuthors(article);
  const { share, shareMenu } = useShare({
    url: article.url,
    title: article.latest.title ?? undefined,
  });
  const { date: dateFormatter } = useWebsiteBuilder();
  const date =
    article.publishedAt &&
    dateFormatter.format(new Date(article.publishedAt), false);

  return (
    <ArticleInfoRow>
      {(authors.length > 0 || date) && (
        <ArticleByline>
          {authors.length > 0 && (
            <>
              {t('articleList.by')}{' '}
              {authors.map(({ author }, index) => (
                <Fragment key={author.id}>
                  {index > 0 && ', '}
                  {author.url ?
                    <Link
                      href={author.url}
                      color="inherit"
                      underline="always"
                    >
                      {author.name}
                    </Link>
                  : author.name}
                </Fragment>
              ))}
              {date && ', '}
            </>
          )}
          {date && (
            <time
              dateTime={article.publishedAt ?? undefined}
              suppressHydrationWarning
            >
              {date}
            </time>
          )}
        </ArticleByline>
      )}

      <ArticleShareButton
        type="button"
        onClick={share}
      >
        <ArticleShareIcon aria-hidden />
        {t('article.share')}
      </ArticleShareButton>

      {shareMenu}
    </ArticleInfoRow>
  );
};
