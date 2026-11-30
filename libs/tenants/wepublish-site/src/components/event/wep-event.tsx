import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';
import { EventSEO } from '@wepublish/event/website';
import {
  BuilderEventProps,
  Button,
  Image,
  Link,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { PageLayout } from '../layout';
import { downloadCalendarFile, googleCalendarUrl } from './calendar';

export const EventHeader = styled('header')`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
`;

// Below the name, as wide as the title
export const EventIntro = styled('div')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(3.75)};
  margin-top: ${({ theme }) => theme.spacing(5)};

  ${({ theme }) => theme.breakpoints.up('md')} {
    width: calc(100% * ${({ theme }) => theme.layout.columns.intro});
  }
`;

export const EventFacts = styled('p')`
  ${({ theme }) => theme.typography.subtitle1 as CSSObject}
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing(0, 3.75)};
  margin: 0;
`;

export const EventLead = styled('p')`
  ${({ theme }) => theme.typography.subtitle1 as CSSObject}
  margin: 0;
  color: ${({ theme }) => theme.palette.primary.dark};
`;

export const EventCalendarLinks = styled('div')`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing(2.5, 3.75)};
  margin-top: ${({ theme }) => theme.spacing(1.25)};
`;

// The labels are long, on a narrow screen they wrap instead of overflowing
export const EventCalendarButton = styled(Button)`
  white-space: normal;
`;

// Over the whole width in the format of the design, cut to fit
export const EventImage = styled(Image)`
  width: 100%;
  // The image of the library is at most 80lvh high, this one keeps its format
  max-height: none;
  aspect-ratio: 1273 / 849;
  object-fit: cover;
`;

// The description in the reading column of the texts
export const EventDescription = styled('div')`
  ${({ theme }) => theme.breakpoints.up('md')} {
    width: calc(100% * ${({ theme }) => theme.layout.columns.text});
    justify-self: center;
  }
`;

/**
 * The page of an event: "Event" above its name, date, place and lead, links
 * to save it in a calendar, below the image and the description.
 */
export const WepEvent = ({ className, data }: BuilderEventProps) => {
  const { t } = useTranslation();
  const {
    blocks: { Title, RichText },
    date,
  } = useWebsiteBuilder();

  // The address of the site, known in the browser only
  const [origin, setOrigin] = useState<string>();
  useEffect(() => setOrigin(window.location.origin), []);

  const event = data?.event;

  if (!event) {
    return null;
  }

  return (
    <PageLayout
      as="article"
      className={className}
    >
      <EventSEO event={event} />

      <EventHeader>
        <Title
          __typename="TitleBlock"
          blockStyle={null}
          preTitle={t('eventPage.preTitle')}
          title={event.name}
          lead={null}
        />

        <EventIntro>
          <EventFacts>
            <time
              dateTime={event.startsAt}
              suppressHydrationWarning
            >
              {date.formatRange(
                new Date(event.startsAt),
                event.endsAt ? new Date(event.endsAt) : null
              )}
            </time>
            {event.location && <span>{event.location}</span>}
          </EventFacts>

          {event.lead && <EventLead>{event.lead}</EventLead>}

          <EventCalendarLinks>
            <EventCalendarButton
              variant="tertiary"
              disableRipple
              type="button"
              onClick={() => downloadCalendarFile(event)}
            >
              {t('eventPage.saveCalendarFile')}
            </EventCalendarButton>

            <EventCalendarButton
              variant="tertiary"
              disableRipple
              LinkComponent={Link}
              href={googleCalendarUrl(event, origin)}
              target="_blank"
            >
              {t('eventPage.addToGoogleCalendar')}
            </EventCalendarButton>
          </EventCalendarLinks>
        </EventIntro>
      </EventHeader>

      {event.image && (
        <EventImage
          image={event.image}
          fetchPriority="high"
        />
      )}

      {event.description && (
        <EventDescription>
          <RichText
            __typename="RichTextBlock"
            blockStyle={null}
            richText={event.description}
          />
        </EventDescription>
      )}
    </PageLayout>
  );
};
