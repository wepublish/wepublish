import { screen } from '@testing-library/react';
import {
  mockEvent,
  mockImage,
  mockRichTextParagraph,
  renderWithProviders,
  TestHead,
} from '@wepublish/mocks/website';
import { FullEventFragment } from '@wepublish/website/api';
import { WebsiteBuilderProvider } from '@wepublish/website/builder';
import { renderToString } from 'react-dom/server';
import { Event } from './event';
import { EventSEO, getEventSEO } from './event-seo';

const renderEvent = (event: FullEventFragment | null) =>
  renderWithProviders(
    <Event
      data={event ? { __typename: 'Query', event } : undefined}
      loading={false}
      error={undefined}
    />
  );

const times = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('time'), time =>
    time.getAttribute('dateTime')
  );

describe('Event', () => {
  it('shows the name, location, description and image of the event', () => {
    renderEvent(
      mockEvent({
        name: 'Cool concert',
        location: 'Kaserne Basel',
        description: mockRichTextParagraph('Bring your friends.'),
        image: mockImage({ description: 'Band on stage' }),
      })
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Cool concert' })
    ).toBeInTheDocument();
    expect(screen.getByText('Kaserne Basel')).toBeInTheDocument();
    expect(screen.getByText('Bring your friends.')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Band on stage' })
    ).toBeInTheDocument();
  });

  it('shows when the event starts and ends', () => {
    const { container } = renderEvent(
      mockEvent({
        startsAt: '2023-01-01T18:00:00.000Z',
        endsAt: '2023-01-01T23:00:00.000Z',
      })
    );

    expect(times(container)).toEqual([
      '2023-01-01T18:00:00.000Z',
      '2023-01-01T23:00:00.000Z',
    ]);
  });

  it('shows only the start when the event has no end', () => {
    const { container } = renderEvent(
      mockEvent({ startsAt: '2023-01-01T18:00:00.000Z', endsAt: null })
    );

    expect(times(container)).toEqual(['2023-01-01T18:00:00.000Z']);
  });

  it('says the venue is not known yet when the event has no location', () => {
    renderEvent(mockEvent({ location: null }));

    expect(
      screen.getByText('Veranstaltungsort noch nicht bekannt')
    ).toBeInTheDocument();
  });

  it('leaves out the image when the event has none', () => {
    const { container } = renderEvent(mockEvent({ image: null }));

    expect(container.querySelector('img')).toBeNull();
  });

  it('keeps a closing script tag in the name inside the JSON-LD', () => {
    const event = mockEvent({
      name: '</script><img src=x onerror=alert(1)>',
    });

    const html = renderToString(
      <WebsiteBuilderProvider
        Head={TestHead}
        meta={{ siteTitle: 'Site' }}
      >
        <EventSEO event={event} />
      </WebsiteBuilderProvider>
    );
    const [, jsonLd] =
      html.match(/<script type="application\/ld\+json">(.*?)<\/script>/) ?? [];

    expect(JSON.parse(jsonLd)).toEqual(getEventSEO(event).schema);
  });
});
