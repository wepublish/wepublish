import { Test, TestingModule } from '@nestjs/testing';
import { KulturagendaParser } from './kulturagenda-parser';
import { XMLEventType } from './xmlTypes';
import { HttpService } from '@nestjs/axios';
import { of } from 'rxjs';

const XMLEventMock: XMLEventType = {
  Title: ['Event 1'],
  Subtitle: [''],
  ShortDescription: [''],
  LongDescription: [''],
  $: {
    ownerid: '',
    owner: '',
    originId: '',
    lastUpdate: '',
    languageCode: '',
    startDate: '',
    startTime: '',
    endDate: '',
    endTime: '',
  },
  CastInformation: ['Cast info 1'],
  PriceInformation: [''],
  TicketInformation: [''],
  ExternalURL: [''],
  OriginURL: [''],
  Location: [
    {
      LocationId: [''],
      LocationName: [''],
      LocationAdress: [''],
    },
  ],
  ActivityDates: [
    {
      ActivityDate: [
        {
          $: {
            ownerid: '',
            owner: '',
            originId: '',
            lastUpdate: '',
            languageCode: '',
            startDate: '',
            startTime: '',
            endDate: '',
            endTime: '',
          },
        },
      ],
    },
  ],
  ActivityMultimedia: [
    {
      Images: [],
      Videos: [''],
    },
  ],
  ActivitySettings: [
    {
      Branches: [''],
      Genres: [''],
      EventTypes: [''],
    },
  ],
};

// Mocked XML data for testing
const mockedXMLData = {
  'kdz:exportActivities': {
    Activities: [
      {
        Activity: [
          {
            ...XMLEventMock,
            Title: ['Event 1'],
          },
          {
            ...XMLEventMock,
            Title: ['Event 2'],
            ActivityDates: [
              {
                ActivityDate: [
                  {
                    $: {
                      startDate: '2030-06-29',
                      startTime: '14:00:00',
                      endDate: '2030-06-29',
                      endTime: '16:00:00',
                    },
                  },
                ],
              },
            ],
          },
          {
            ...XMLEventMock,
            Title: ['Event 3'],
            ActivityDates: [
              {
                ActivityDate: [
                  {
                    $: {
                      startDate: '2030-06-30',
                      startTime: '18:00:00',
                      endDate: '2030-06-30',
                      endTime: '20:00:00',
                    },
                  },
                ],
              },
            ],
          },
          {
            ...XMLEventMock,
            Title: ['Past Event'],
            ActivityDates: [
              {
                ActivityDate: [
                  {
                    $: {
                      startDate: '2022-06-25',
                      startTime: '10:00:00',
                      endDate: '2022-06-25',
                      endTime: '12:00:00',
                    },
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
};

vi.mock('xml2js', () => {
  const Parser = vi.fn(function () {
    return {
      parseStringPromise: vi.fn(() => Promise.resolve(mockedXMLData)),
    };
  });

  return { default: { Parser }, Parser };
});

describe('fetchAndParseKulturagenda', () => {
  let parser: KulturagendaParser;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KulturagendaParser,
        {
          provide: HttpService,
          useValue: {
            get: () => of({ data: mockedXMLData }),
          },
        },
      ],
    }).compile();

    parser = module.get<KulturagendaParser>(KulturagendaParser);
  });

  it('should fetch XML data and parse upcoming events correctly', async () => {
    const url = 'https://example.com/events.xml';
    const source = 'Kulturagenda';

    const events = await parser.fetchAndParseKulturagenda(url, source);

    expect(events).toHaveLength(2);

    expect(events[0].name).toBe('Event 2');
    expect(events[0].startsAt).toEqual(new Date('2030-06-29T14:00:00.000Z'));
    expect(events[0].endsAt).toEqual(new Date('2030-06-29T16:00:00'));

    expect(events[1].name).toBe('Event 3');
    expect(events[1].startsAt).toEqual(new Date('2030-06-30T18:00:00'));
    expect(events[1].endsAt).toEqual(new Date('2030-06-30T20:00:00'));
  });

  it('should return undefined if the event has a past start date', () => {
    const XMLEvent = {
      ...XMLEventMock,
      Title: ['Past Event'],
      ActivityDates: [
        {
          ActivityDate: [
            {
              $: {
                startDate: '2022-06-25',
                startTime: '10:00:00',
                endDate: '2022-06-25',
                endTime: '12:00:00',
              },
            },
          ],
        },
      ],
    };

    const result = parser.upcomingOnly(XMLEvent as XMLEventType);
    expect(result).toBeUndefined();
  });

  it('turns an HTML description into a Tiptap document', () => {
    const event = parser['parseXMLEventToWpEvent'](
      {
        ...XMLEventMock,
        LongDescription: ['<p>Ein <b>Konzert</b> &amp; mehr</p>'],
      },
      'Kulturagenda'
    );

    expect(event.description).toStrictEqual({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Ein Konzert & mehr' }],
        },
      ],
    });
  });

  it('describes an event without any description by its source', () => {
    const event = parser['parseXMLEventToWpEvent'](
      { ...XMLEventMock, CastInformation: [''] },
      'Kulturagenda'
    );

    expect(event.description).toStrictEqual({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Event imported from Kulturagenda' }],
        },
      ],
    });
  });

  const paragraphs = (...texts: string[]) => ({
    type: 'doc',
    content: texts.map(text => ({
      type: 'paragraph',
      content: [{ type: 'text', text }],
    })),
  });

  it('starts a new paragraph at block tags and line breaks', () => {
    const event = parser['parseXMLEventToWpEvent'](
      {
        ...XMLEventMock,
        LongDescription: [
          '<h3>Mio, mein Mio</h3>Ein Tanzmärchen über die Kraft der Freundschaft' +
            '<p>Astrid Lindgrens <em>berührende</em>  Geschichte</p>\n\n<p>&nbsp;</p><p>‍</p>' +
            '<p>Regie: Jessica Wohlwend<br />Musik:\tRoxanne</p>' +
            '<ul>\n\t<li>Fiona: Vocals</li><li>Eias: Keys</li>\n</ul>' +
            '<div>Eintritt: CHF 12\r\nSprache: Englisch</div>',
        ],
      },
      'Kulturagenda'
    );

    expect(event.description).toStrictEqual(
      paragraphs(
        'Mio, mein Mio',
        'Ein Tanzmärchen über die Kraft der Freundschaft',
        'Astrid Lindgrens berührende Geschichte',
        'Regie: Jessica Wohlwend',
        'Musik: Roxanne',
        'Fiona: Vocals',
        'Eias: Keys',
        'Eintritt: CHF 12',
        'Sprache: Englisch'
      )
    );
  });

  it('decodes HTML entities once, after removing the tags', () => {
    const event = parser['parseXMLEventToWpEvent'](
      {
        ...XMLEventMock,
        LongDescription: [
          '<p>Vers l&#039;Ouvert &amp; &quot;Tier&quot;&nbsp;&#x2013; un&shy;ter</p>' +
            '<p>&lt;b&gt;fett&lt;/b&gt; &amp;lt; Bud&K ?a=1&lat=2 &unknown; &#99999999;</p>',
        ],
      },
      'Kulturagenda'
    );

    expect(event.description).toStrictEqual(
      paragraphs(
        'Vers l\'Ouvert & "Tier" – un­ter',
        '<b>fett</b> &lt; Bud&K ?a=1&lat=2 &unknown; �'
      )
    );
  });

  it('takes the short description when the long one has no text', () => {
    const event = parser['parseXMLEventToWpEvent'](
      {
        ...XMLEventMock,
        LongDescription: ['<p>&nbsp;</p>\n<p></p>'],
        ShortDescription: ['Ein Abend im Theater'],
      },
      'Kulturagenda'
    );

    expect(event.description).toStrictEqual(paragraphs('Ein Abend im Theater'));
  });

  it('joins the lines of the name with spaces and of the location with commas', () => {
    const event = parser['parseXMLEventToWpEvent'](
      {
        ...XMLEventMock,
        Title: ['<p>Uno &amp; Due</p>\n<p>Vers l&#039;Ouvert</p>'],
        Location: [
          {
            LocationId: [''],
            LocationName: [''],
            LocationAdress: ['Unterer Rheinweg 26<br/>4058 Basel'],
          },
        ],
      },
      'Kulturagenda'
    );

    expect(event.name).toBe("Uno & Due Vers l'Ouvert");
    expect(event.location).toBe('Unterer Rheinweg 26, 4058 Basel');
  });

  it('leaves the location empty when it holds only a line break', () => {
    const event = parser['parseXMLEventToWpEvent'](
      {
        ...XMLEventMock,
        Location: [
          { LocationId: [''], LocationName: [''], LocationAdress: ['<br/> '] },
        ],
      },
      'Kulturagenda'
    );

    expect(event.location).toBe('');
  });
});
