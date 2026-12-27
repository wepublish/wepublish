import { EventStatus } from '@prisma/client';
import { isBefore, startOfDay } from 'date-fns';
import xml2js from 'xml2js';
import { EventFromSource } from './events-import.model';
import { XMLEventType } from './xmlTypes';
import { HttpService } from '@nestjs/axios';
import { lastValueFrom } from 'rxjs';
import { Injectable } from '@nestjs/common';

const BLOCK_TAG = /<\/?(?:p|div|li|h[1-6]|br)\b[^>]*>/gi;
const TAG = /<[^>]+>/g;
const ENTITY = /&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi;
const NAMED_ENTITIES = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
  ['nbsp', '\u00a0'],
  ['shy', '\u00ad'],
]);
const SPACES = /[ \t\f\v]{2,}|[\t\f\v]/g;
const VISIBLE = /[^\s\u200b-\u200d\u2060\ufeff]/;

const decodeEntities = (text: string) =>
  text.replace(ENTITY, (entity, decimal, hex, name) => {
    if (name) {
      return NAMED_ENTITIES.get(name) ?? entity;
    }

    const codePoint = decimal ? Number(decimal) : parseInt(hex, 16);
    const valid =
      codePoint > 0 &&
      codePoint <= 0x10ffff &&
      (codePoint < 0xd800 || codePoint > 0xdfff);

    return String.fromCodePoint(valid ? codePoint : 0xfffd);
  });

const toLines = (html = '') =>
  decodeEntities(html.replace(BLOCK_TAG, '\n').replace(TAG, ''))
    .split(/\r\n?|\n/)
    .map(line => line.replace(SPACES, ' ').trim())
    .filter(line => VISIBLE.test(line));

const toRichText = (lines: string[]) => ({
  type: 'doc',
  content: lines.map(text => ({
    type: 'paragraph',
    content: [{ type: 'text', text }],
  })),
});

@Injectable()
export class KulturagendaParser {
  constructor(private httpClient: HttpService) {}

  async fetchAndParseKulturagenda(
    urlToQuery: string,
    source: string
  ): Promise<EventFromSource[]> {
    const eventsParsedXML = await this.getXMLfromURL(urlToQuery);
    const events =
      eventsParsedXML['kdz:exportActivities']?.Activities[0]?.Activity;

    // only take events that take time in the future
    const upcomingEvents = events.filter((event: XMLEventType) =>
      this.upcomingOnly(event)
    );

    // parse their structure to ours
    const importedEvents = upcomingEvents?.map((a: XMLEventType) => {
      return this.parseXMLEventToWpEvent(a, source);
    });

    return importedEvents;
  }

  upcomingOnly(XMLEvent: XMLEventType) {
    const today = startOfDay(new Date());

    const startDate =
      XMLEvent &&
      XMLEvent.ActivityDates &&
      typeof XMLEvent.ActivityDates[0] !== 'string' &&
      XMLEvent.ActivityDates[0]?.ActivityDate &&
      XMLEvent.ActivityDates[0]?.ActivityDate[0]?.['$'] &&
      XMLEvent.ActivityDates[0]?.ActivityDate[0]?.['$'].startDate;

    if (!startDate || isBefore(new Date(startDate), today)) {
      return;
    }

    return XMLEvent;
  }

  private getFallbackDesc(source: string) {
    return `Event imported from ${source}`;
  }

  private async getXMLfromURL(url: string) {
    const parser = new xml2js.Parser({ async: true });

    try {
      const content = (await lastValueFrom(this.httpClient.get(url))).data;
      const data = await parser.parseStringPromise(content);

      return data;
    } catch (e) {
      throw Error('Unable to get any data from the provided xml.');
    }
  }

  private getImageUrl(event: XMLEventType) {
    return (
      (event?.ActivityMultimedia?.length &&
        event?.ActivityMultimedia[0]?.Images.length &&
        event?.ActivityMultimedia[0]?.Images[0]?.Image?.length &&
        event?.ActivityMultimedia[0]?.Images[0]?.Image[0].$?.url) ||
      null
    );
  }

  private parseXMLEventToWpEvent(XMLEvent: XMLEventType, source: string) {
    const activityDate =
      (XMLEvent &&
        XMLEvent.ActivityDates &&
        typeof XMLEvent.ActivityDates[0] !== 'string' &&
        XMLEvent.ActivityDates[0]?.ActivityDate &&
        XMLEvent.ActivityDates[0]?.ActivityDate[0]?.['$'] &&
        XMLEvent.ActivityDates[0]?.ActivityDate[0]?.['$']) ||
      null;

    const startDate = activityDate?.startDate;
    const startTime = activityDate?.startTime;
    const endDate = activityDate?.endDate;
    const endTime = activityDate?.endTime;

    const start = `${startDate} ${startTime}`;
    const end = endDate ? `${endDate} ${endTime}` : null;

    const descriptionLines = [
      XMLEvent.LongDescription[0],
      XMLEvent.ShortDescription[0],
      XMLEvent.CastInformation[0],
    ]
      .map(toLines)
      .find(lines => lines.length) ?? [this.getFallbackDesc(source)];

    const parsedEvent = {
      id: XMLEvent['$'].originId,
      modifiedAt: new Date(XMLEvent['$'].lastUpdate || ''),
      name: toLines(XMLEvent.Title[0]).join(' '),
      description: toRichText(descriptionLines),
      status: EventStatus.Scheduled,
      imageUrl: this.getImageUrl(XMLEvent),
      externalSourceId: XMLEvent['$'].originId,
      externalSourceName: source,
      location: toLines(XMLEvent.Location[0]?.LocationAdress?.[0]).join(', '),
      startsAt: start ? new Date(start.trim()) : null,
      endsAt: end ? new Date(end.trim()) : null,
    };

    return parsedEvent;
  }
}
