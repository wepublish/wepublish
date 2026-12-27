import { HttpService } from '@nestjs/axios';
import { of } from 'rxjs';
import { KulturagendaParser } from './kulturagenda-parser';

const EVENTS = 2000;

const filler =
  'Muheim nimmt uns mit auf die rasanteste Taxifahrt seines Lebens, irgendwo zwischen Euphorie und Eskalation. ';

const longDescription = (i: number) =>
  `<h3>Konzert ${i}</h3>Ein Abend über die Kraft der Freundschaft` +
  `<p>Stefanie Elias &amp; André Reitter<br />\nLive Musik: Roxanne</p>\n\n` +
  `<ul>\n\t<li>Fiona: Vocals &amp; Bass</li>\n\t<li>Eias: Keys</li>\n</ul>\n` +
  `<p><strong>${filler.repeat(12)}</strong></p>`;

const activity = (i: number) =>
  `<Activity originId="${i}" lastUpdate="2026-12-17 01:45">` +
  `<Title><![CDATA[Konzert ${i}]]></Title>` +
  `<ShortDescription><![CDATA[]]></ShortDescription>` +
  `<LongDescription><![CDATA[${longDescription(i)}]]></LongDescription>` +
  `<CastInformation><![CDATA[]]></CastInformation>` +
  `<Location><LocationAdress><![CDATA[Unterer Rheinweg 26<br/>4058 Basel]]></LocationAdress></Location>` +
  `<ActivityDates><ActivityDate startDate="2099-01-01" startTime="20:00:00" endDate="2099-01-01" endTime="22:00:00"/></ActivityDates>` +
  `<ActivityMultimedia><Images/><Videos/></ActivityMultimedia>` +
  `</Activity>`;

const feed =
  `<?xml version="1.0" encoding="UTF-8"?>` +
  `<kdz:exportActivities xmlns:kdz="https://www.kulturzueri.ch"><Activities>` +
  Array.from({ length: EVENTS }, (_, i) => activity(i)).join('') +
  `</Activities></kdz:exportActivities>`;

describe('KulturagendaParser on a feed of 2000 events', () => {
  it('parses it in small steps that let other requests run', async () => {
    const parser = new KulturagendaParser({
      get: () => of({ data: feed }),
    } as unknown as HttpService);

    let ticks = 0;
    let longestBlock = 0;
    let lastTick = performance.now();
    const ticker = setInterval(() => {
      const now = performance.now();
      ticks++;
      longestBlock = Math.max(longestBlock, now - lastTick);
      lastTick = now;
    }, 1);

    const events = await parser.fetchAndParseKulturagenda(
      'https://example.com/feed.xml',
      'AgendaBasel'
    );

    longestBlock = Math.max(longestBlock, performance.now() - lastTick);
    clearInterval(ticker);

    expect(events).toHaveLength(EVENTS);
    expect(events[EVENTS - 1]).toMatchObject({
      id: `${EVENTS - 1}`,
      name: `Konzert ${EVENTS - 1}`,
      location: 'Unterer Rheinweg 26, 4058 Basel',
      description: {
        type: 'doc',
        content: [
          `Konzert ${EVENTS - 1}`,
          'Ein Abend über die Kraft der Freundschaft',
          'Stefanie Elias & André Reitter',
          'Live Musik: Roxanne',
          'Fiona: Vocals & Bass',
          'Eias: Keys',
          filler.repeat(12).trim(),
        ].map(text => ({
          type: 'paragraph',
          content: [{ type: 'text', text }],
        })),
      },
    });
    expect(
      events.every(event => event.description?.content?.length === 7)
    ).toBe(true);
    expect(longestBlock).toBeLessThan(1000);
    expect(ticks).toBeGreaterThan(10);
  }, 60_000);
});
