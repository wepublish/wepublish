import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';
import {
  hasBlockStyle,
  selectTeaserImage,
  selectTeaserTarget,
  selectTeaserTitle,
  selectTeaserUrl,
} from '@wepublish/block-content/website';
import { FullTeaserFragment } from '@wepublish/website/api';
import {
  BuilderImageProps,
  BuilderTeaserSlotsBlockProps,
  Image,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import { useId } from 'react';

import { MediaRowLink } from '../article-list/article-row';
import { BlockHeader, splitButtonTeaser } from '../block-header';
import { WepBlockStyles } from '../block-styles/wep-block-styles';
import { BlockSection } from '../layout';

// The width of the image of an event in the design (Figma "Website", "Events")
const eventImageWidth = 401;

export const isEventList = ({
  blockStyle,
}: Pick<BuilderTeaserSlotsBlockProps, 'blockStyle'>) =>
  hasBlockStyle(WepBlockStyles.EventList)({ blockStyle });

export const EventListWrapper = styled(BlockSection)``;

export const EventListEvents = styled('div')`
  display: grid;
  // Never wider than the screen, even while an image is missing
  grid-template-columns: minmax(0, 1fr);
  gap: ${({ theme }) => theme.spacing(5)};

  ${({ theme }) => theme.breakpoints.up('sm')} {
    gap: ${({ theme }) => theme.spacing(3.75)};
  }
`;

export const EventListEvent = styled('article')``;

export const EventListImage = styled(Image)`
  width: 100%;
  aspect-ratio: 401 / 219;
  object-fit: cover;
`;

export const EventListText = styled('div')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(0.625)};
`;

export const EventListTitle = styled('h3')`
  ${({ theme }) => theme.typography.h3 as CSSObject}
  margin: ${({ theme }) => theme.spacing(0, 0, 1.875)};
`;

export const EventListDetail = styled('p')`
  ${({ theme }) => theme.typography.body1 as CSSObject}
  margin: 0;
  color: ${({ theme }) => theme.palette.primary.dark};
`;

/** An event with its image on the left, name, date and place on the right */
export const EventRow = ({
  className,
  href,
  target,
  image,
  title,
  startsAt,
  endsAt,
  location,
}: {
  className?: string;
  href?: string | null;
  target?: string | null;
  image?: BuilderImageProps['image'] | null;
  title?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  location?: string | null;
}) => {
  const titleId = useId();
  const { date } = useWebsiteBuilder();

  return (
    <EventListEvent
      className={className}
      aria-labelledby={titleId}
    >
      <MediaRowLink
        href={href ?? undefined}
        target={target ?? undefined}
        color="inherit"
        underline="none"
        hasImage={!!image}
        columns={`minmax(0, ${eventImageWidth}px) minmax(0, 1fr)`}
        align="start"
      >
        {image && <EventListImage image={image} />}

        <EventListText>
          <EventListTitle id={titleId}>{title}</EventListTitle>

          {startsAt && (
            <EventListDetail>
              {date.formatRange(
                new Date(startsAt),
                endsAt ? new Date(endsAt) : null
              )}
            </EventListDetail>
          )}
          {location && <EventListDetail>{location}</EventListDetail>}
        </EventListText>
      </MediaRowLink>
    </EventListEvent>
  );
};

const EventListTeaser = ({ teaser }: { teaser: FullTeaserFragment }) => {
  const event = teaser.__typename === 'EventTeaser' ? teaser.event : null;

  return (
    <EventRow
      href={selectTeaserUrl(teaser)}
      target={selectTeaserTarget(teaser)}
      image={selectTeaserImage(teaser)}
      title={selectTeaserTitle(teaser)}
      startsAt={event?.startsAt}
      endsAt={event?.endsAt}
      location={event?.location}
    />
  );
};

/**
 * The next events below each other, with image, name, date and place. A custom
 * teaser without image is the button next to the title (e.g. "Alle anzeigen").
 */
export const EventList = ({
  className,
  title,
  teasers,
}: BuilderTeaserSlotsBlockProps) => {
  const { entries: events, button } = splitButtonTeaser(teasers);

  return (
    <EventListWrapper className={className}>
      <BlockHeader
        title={title}
        button={button}
      />

      <EventListEvents>
        {events.map((teaser, index) => (
          <EventListTeaser
            key={index}
            teaser={teaser}
          />
        ))}
      </EventListEvents>
    </EventListWrapper>
  );
};
