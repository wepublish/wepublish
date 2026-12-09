import { SlimArticleFragment } from '@wepublish/website/api';
import { useWebsiteBuilder } from '@wepublish/website/builder';
import { useTranslation } from 'react-i18next';

import { PageLayout, PaginationBar } from '../layout';
import { ArticleRow, ArticleRows } from './article-row';

export const articlesPerPage = 10;

/**
 * The articles of the current language below the title of the overview, ten
 * per page as the API pages them.
 */
export const WepArticleOverview = ({
  articles,
  articleCount,
  page = 1,
  onPageChange,
}: {
  /** The articles of this page */
  articles: SlimArticleFragment[];
  /** All articles, for the number of pages */
  articleCount: number;
  page?: number;
  onPageChange: (page: number) => void;
}) => {
  const { t } = useTranslation();
  const {
    blocks: { Title },
    elements: { Pagination },
  } = useWebsiteBuilder();

  const pageCount = Math.ceil(articleCount / articlesPerPage);

  return (
    <PageLayout>
      <Title
        __typename="TitleBlock"
        blockStyle={null}
        preTitle={t('articleList.overviewPreTitle')}
        title={t('articleList.overviewTitle')}
        lead={null}
      />

      <ArticleRows>
        {articles.map(article => (
          <ArticleRow
            key={article.id}
            href={article.url}
            image={article.latest.image}
            title={article.latest.title}
            lead={article.latest.lead}
            authors={
              article.latest.hideAuthor ?
                []
              : article.latest.authors.map(({ author }) => author.name)
            }
            date={article.publishedAt}
          />
        ))}
      </ArticleRows>

      {pageCount > 1 && (
        <PaginationBar>
          <Pagination
            page={page}
            count={pageCount}
            showFirstButton
            showLastButton
            onChange={(_, value) => onPageChange(value)}
          />
        </PaginationBar>
      )}
    </PageLayout>
  );
};
