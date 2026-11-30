import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';
import { joinAuthorNames } from '@wepublish/block-content/website';
import {
  BuilderImageProps,
  Image,
  Link,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

export type ArticleRowProps = {
  href?: string | null;
  target?: string | null;
  image?: BuilderImageProps['image'] | null;
  title?: string | null;
  lead?: string | null;
  authors?: string[] | null;
  date?: string | null;
};

type MediaRowLinkProps = {
  /** Whether the row starts with an image */
  hasImage: boolean;
  /** The columns of the image and the text, when there is an image */
  columns: string;
  /** How the image and the text line up (default: centred) */
  align?: 'center' | 'start';
};

const mediaRowLinkProps = new Set(['hasImage', 'columns', 'align']);

/**
 * A linked row (article, event) with its image on the left from sm up. Without
 * an image, the text takes the whole width. Pass `color="inherit"` and
 * `underline="none"`.
 */
export const MediaRowLink = styled(Link, {
  shouldForwardProp: prop => !mediaRowLinkProps.has(prop),
})<MediaRowLinkProps>`
  display: grid;
  // Never wider than the screen, even while the image is missing
  grid-template-columns: minmax(0, 1fr);
  gap: ${({ theme }) => theme.spacing(2)};

  ${({ theme, hasImage, columns, align = 'center' }) =>
    hasImage ?
      {
        [theme.breakpoints.up('sm')]: {
          gridTemplateColumns: columns,
          alignItems: align,
          gap: theme.spacing(3.75),
        },
      }
    : undefined}
`;

export const ArticleRowWrapper = styled('article')``;

export const ArticleRowImage = styled(Image)`
  width: 100%;
  aspect-ratio: 488 / 330;
  object-fit: cover;
`;

export const ArticleRowText = styled('div')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1.875)};
`;

export const ArticleRowTitle = styled('h2')`
  ${({ theme }) => theme.typography.h3 as CSSObject}
  margin: 0;
`;

export const ArticleRowLead = styled('p')`
  ${({ theme }) => theme.typography.body1 as CSSObject}
  margin: 0;
`;

export const ArticleRowMeta = styled('p')`
  ${({ theme }) => theme.typography.caption as CSSObject}
  margin: 0;
  color: ${({ theme }) => theme.palette.meta.main};
`;

/**
 * An article in a list: the image on the left, the title, the lead and
 * "von <authors>, <date>" on the right.
 */
export const ArticleRow = ({
  href,
  target,
  image,
  title,
  lead,
  authors,
  date,
}: ArticleRowProps) => {
  const { t } = useTranslation();
  const { date: dateFormatter } = useWebsiteBuilder();
  const titleId = useId();

  const byline =
    authors?.length ?
      `${t('articleList.by')} ${joinAuthorNames(authors, ', ', ', ')}`
    : undefined;
  const meta = [byline, date && dateFormatter.format(new Date(date), false)]
    .filter(Boolean)
    .join(', ');

  return (
    <ArticleRowWrapper aria-labelledby={titleId}>
      <MediaRowLink
        href={href ?? undefined}
        target={target ?? undefined}
        color="inherit"
        underline="none"
        hasImage={!!image}
        columns="minmax(0, 488fr) minmax(0, 752fr)"
      >
        {image && <ArticleRowImage image={image} />}

        <ArticleRowText>
          <ArticleRowTitle id={titleId}>{title}</ArticleRowTitle>
          {lead && <ArticleRowLead>{lead}</ArticleRowLead>}
          {meta && <ArticleRowMeta>{meta}</ArticleRowMeta>}
        </ArticleRowText>
      </MediaRowLink>
    </ArticleRowWrapper>
  );
};

export const ArticleRows = styled('div')`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: ${({ theme }) => theme.spacing(6)};

  ${({ theme }) => theme.breakpoints.up('sm')} {
    gap: ${({ theme }) => theme.spacing(9.375)};
  }
`;
