import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';
import { FullAuthorFragment } from '@wepublish/website/api';
import {
  BuilderImageProps,
  Button,
  Image,
  Link,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { ButtonLabel, isMailto } from '../author/author-page';
import { PageLayout } from '../layout';

// Four next to each other on large screens, fewer where the e-mail would not fit
export const TeamMembers = styled('div')`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: ${({ theme }) => theme.spacing(6.25, 3.75)};

  ${({ theme }) => theme.breakpoints.up('sm')} {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  ${({ theme }) => theme.breakpoints.up('md')} {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    row-gap: ${({ theme }) => theme.spacing(7.5)};
  }

  ${({ theme }) => theme.breakpoints.up('lg')} {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
`;

export const TeamMember = styled('article')`
  display: grid;
  align-content: start;
  gap: ${({ theme }) => theme.spacing(3.75)};
`;

export const TeamMemberPortrait = styled(Image)`
  width: 100%;
  aspect-ratio: 500 / 667;
  object-fit: cover;
`;

export const TeamMemberText = styled('div')`
  display: grid;
  justify-items: start;
`;

export const TeamMemberName = styled('h2')`
  ${({ theme }) => theme.typography.h3 as CSSObject}
  margin: 0;
`;

export const TeamMemberJob = styled('p')`
  ${({ theme }) => theme.typography.body1 as CSSObject}
  margin: ${({ theme }) => theme.spacing(1.875, 0, 0)};
`;

export const TeamMemberMail = styled(Button)`
  max-width: 100%;
  margin-top: ${({ theme }) => theme.spacing(3.75)};
`;

const mailOf = ({ links }: FullAuthorFragment) =>
  links?.find(({ url }) => isMailto(url))?.url;

/** A person with portrait, name, job title and e-mail address, e.g. in the team */
export const PersonCard = ({
  image,
  name,
  href,
  target,
  jobTitle,
  mail,
  nameAs = 'h2',
}: {
  image?: BuilderImageProps['image'] | null;
  name?: string | null;
  /** The page of the person, the name is plain text without */
  href?: string | null;
  target?: string | null;
  jobTitle?: string | null;
  /** The whole "mailto:" address, shown as button labelled with the address */
  mail?: string | null;
  /** The heading level of the name, one below the title above the people */
  nameAs?: 'h2' | 'h3';
}) => {
  const nameId = useId();

  return (
    <TeamMember aria-labelledby={nameId}>
      {image && <TeamMemberPortrait image={image} />}

      <TeamMemberText>
        <TeamMemberName
          as={nameAs}
          id={nameId}
        >
          {href ?
            <Link
              href={href}
              target={target ?? undefined}
              color="inherit"
              underline="none"
            >
              {name}
            </Link>
          : name}
        </TeamMemberName>

        {jobTitle && <TeamMemberJob>{jobTitle}</TeamMemberJob>}

        {mail && (
          <TeamMemberMail
            variant="tertiary"
            disableRipple
            LinkComponent={Link}
            href={mail}
          >
            <ButtonLabel>{mail.replace(/^mailto:/, '')}</ButtonLabel>
          </TeamMemberMail>
        )}
      </TeamMemberText>
    </TeamMember>
  );
};

/**
 * The team: the title of the page and every person not hidden from it, with
 * portrait, name (linked to the page of the person), job title and the
 * e-mail address of a "mailto:" link as button.
 */
export const WepTeamPage = ({ authors }: { authors: FullAuthorFragment[] }) => {
  const { t } = useTranslation();
  const {
    blocks: { Title },
  } = useWebsiteBuilder();

  return (
    <PageLayout>
      <Title
        __typename="TitleBlock"
        blockStyle={null}
        preTitle={t('teamPage.preTitle')}
        title={t('teamPage.title')}
        lead={t('teamPage.lead')}
      />

      <TeamMembers>
        {authors
          .filter(author => !author.hideOnTeam)
          .map(author => (
            <PersonCard
              key={author.id}
              image={author.image}
              name={author.name}
              href={author.url}
              jobTitle={author.jobTitle}
              mail={mailOf(author)}
            />
          ))}
      </TeamMembers>
    </PageLayout>
  );
};
