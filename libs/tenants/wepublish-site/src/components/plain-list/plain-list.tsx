import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';
import { Link } from '@wepublish/website/builder';
import { ReactNode, useId } from 'react';

// Entries without image below each other, separated by grey lines
export const PlainList = styled('div')`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
`;

export const PlainListItem = styled('article')`
  & + & {
    border-top: ${({ theme }) =>
      `${theme.layout.borderWidth.thin}px solid ${theme.palette.meta.main}`};
    margin-top: ${({ theme }) => theme.spacing(3.125)};
    padding-top: ${({ theme }) => theme.spacing(3.125)};

    ${({ theme }) => theme.breakpoints.up('md')} {
      margin-top: ${({ theme }) => theme.spacing(4.375)};
      padding-top: ${({ theme }) => theme.spacing(4.375)};
    }
  }
`;

export const PlainListLink = styled(Link)`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1.875)};
`;

export const PlainListTitle = styled('h3')`
  ${({ theme }) => theme.typography.h4 as CSSObject}
  margin: 0;
`;

export const PlainListDetails = styled('p')`
  ${({ theme }) => theme.typography.body1 as CSSObject}
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing(0, 2.5)};
  margin: 0;
  color: ${({ theme }) => theme.palette.primary.dark};
`;

/** An entry of a plain list: its title and details (e.g. date and place) below */
export const PlainListEntry = ({
  href,
  target,
  title,
  details,
}: {
  href?: string | null;
  target?: string;
  title?: string | null;
  details: Array<ReactNode | null | undefined>;
}) => {
  const titleId = useId();
  const shownDetails = details.filter(Boolean);

  return (
    <PlainListItem aria-labelledby={titleId}>
      <PlainListLink
        href={href ?? undefined}
        target={target}
        color="inherit"
        underline="none"
      >
        <PlainListTitle id={titleId}>{title}</PlainListTitle>

        {shownDetails.length > 0 && (
          <PlainListDetails>
            {shownDetails.map((detail, index) => (
              <span key={index}>{detail}</span>
            ))}
          </PlainListDetails>
        )}
      </PlainListLink>
    </PlainListItem>
  );
};
