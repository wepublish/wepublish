import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';
import {
  hasBlockStyle,
  isFilledTeaser,
  selectTeaserImage,
  selectTeaserLead,
  selectTeaserPreTitle,
  selectTeaserTarget,
  selectTeaserTitle,
  selectTeaserUrl,
} from '@wepublish/block-content/website';
import { FullTeaserFragment } from '@wepublish/website/api';
import { BuilderTeaserSlotsBlockProps, Link } from '@wepublish/website/builder';
import { useId } from 'react';

import {
  AuthorPortrait,
  AuthorProfile,
  isMailto,
  ProfileLinks,
} from '../author/author-page';
import { BlockHeader } from '../block-header';
import { WepBlockStyles } from '../block-styles/wep-block-styles';
import { BlockSection } from '../layout';
import { PersonCard, TeamMembers } from '../team/team-page';

export { isMailto };

export type PersonLink = { label: string; url: string };

export const isPeople = ({
  blockStyle,
}: Pick<BuilderTeaserSlotsBlockProps, 'blockStyle'>) =>
  hasBlockStyle(WepBlockStyles.People)({ blockStyle });

export const isPeopleList = ({
  blockStyle,
}: Pick<BuilderTeaserSlotsBlockProps, 'blockStyle'>) =>
  hasBlockStyle(WepBlockStyles.PeopleList)({ blockStyle });

// A web address, an e-mail address or a page of this site ("/…", not "//…")
const isLinkValue = (value: string) =>
  /^(https?:\/\/|mailto:|\/(?!\/))/i.test(value);

/**
 * The links of a person: the properties of a custom teaser that are links, the
 * key as label ("LinkedIn", "E-Mail"), the value as address ("https://…",
 * "mailto:…"). The website query does not fetch the "public" flag of a
 * property, so a property that is no link ("Ort": "Bern") is left out instead.
 */
export const selectPersonLinks = (teaser: FullTeaserFragment): PersonLink[] =>
  teaser.__typename === 'CustomTeaser' ?
    (teaser.properties ?? [])
      .filter(({ key, value }) => key && value && isLinkValue(value))
      .map(({ key, value }) => ({ label: key, url: value }))
  : [];

/** The first e-mail address ("mailto:…") among the links of a person */
export const selectPersonMail = (teaser: FullTeaserFragment) =>
  selectPersonLinks(teaser).find(({ url }) => isMailto(url))?.url;

export const PeopleWrapper = styled(BlockSection)``;

export const PeopleRows = styled('div')`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: ${({ theme }) => theme.spacing(6.25)};
`;

export const PersonRowText = styled('div')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(3.75)};
`;

export const PersonRowHeader = styled('div')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1.875)};
`;

export const PersonRowName = styled('h3')`
  ${({ theme }) => theme.typography.h3 as CSSObject}
  margin: 0;
`;

export const PersonRowJob = styled('p')`
  ${({ theme }) => theme.typography.body1 as CSSObject}
  margin: 0;
`;

// The lead is plain text: its line breaks separate the paragraphs
export const PersonRowLead = styled('p')`
  ${({ theme }) => theme.typography.body1 as CSSObject}
  margin: 0;
  white-space: pre-line;
`;

/**
 * A person in a row: the portrait on the left, the name, the job title, the
 * text and the links on the right
 */
export const PersonRow = ({ teaser }: { teaser: FullTeaserFragment }) => {
  const nameId = useId();
  const image = selectTeaserImage(teaser);
  const url = selectTeaserUrl(teaser);
  const jobTitle = selectTeaserPreTitle(teaser);
  const lead = selectTeaserLead(teaser);

  return (
    <AuthorProfile
      as="article"
      aria-labelledby={nameId}
      hasPortrait={!!image}
    >
      {image && <AuthorPortrait image={image} />}

      <PersonRowText>
        <PersonRowHeader>
          <PersonRowName id={nameId}>
            {url ?
              <Link
                href={url}
                target={selectTeaserTarget(teaser)}
                color="inherit"
                underline="none"
              >
                {selectTeaserTitle(teaser)}
              </Link>
            : selectTeaserTitle(teaser)}
          </PersonRowName>

          {jobTitle && <PersonRowJob>{jobTitle}</PersonRowJob>}
        </PersonRowHeader>

        {lead && <PersonRowLead>{lead}</PersonRowLead>}

        <ProfileLinks links={selectPersonLinks(teaser)} />
      </PersonRowText>
    </AuthorProfile>
  );
};

/**
 * The people of a block (e.g. "Team", "Stiftungsrat") in a grid as on the
 * team page: portrait, name, job title and the e-mail address as button. One
 * custom teaser per person, see `selectPersonLinks`.
 */
export const People = ({
  className,
  title,
  teasers,
}: BuilderTeaserSlotsBlockProps) => (
  <PeopleWrapper className={className}>
    <BlockHeader title={title} />

    <TeamMembers>
      {teasers.filter(isFilledTeaser).map((teaser, index) => (
        <PersonCard
          key={index}
          nameAs="h3"
          image={selectTeaserImage(teaser)}
          name={selectTeaserTitle(teaser)}
          href={selectTeaserUrl(teaser)}
          target={selectTeaserTarget(teaser)}
          jobTitle={selectTeaserPreTitle(teaser)}
          mail={selectPersonMail(teaser)}
        />
      ))}
    </TeamMembers>
  </PeopleWrapper>
);

/**
 * The people of a block one per row, larger, with their text (the lead) and
 * all their links
 */
export const PeopleList = ({
  className,
  title,
  teasers,
}: BuilderTeaserSlotsBlockProps) => (
  <PeopleWrapper className={className}>
    <BlockHeader title={title} />

    <PeopleRows>
      {teasers.filter(isFilledTeaser).map((teaser, index) => (
        <PersonRow
          key={index}
          teaser={teaser}
        />
      ))}
    </PeopleRows>
  </PeopleWrapper>
);
