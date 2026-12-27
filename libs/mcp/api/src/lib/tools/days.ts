import { addDays, endOfMonth, format, isValid } from 'date-fns';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { OperationRefused } from '../graphql/operation-guard';

export type Day = { first: string; last: string };

export type DayRange = {
  from?: Date;
  before?: Date;
  firstDay?: string;
  lastDay?: string;
};

const RELATIVE: Record<string, number> = {
  today: 0,
  now: 0,
  heute: 0,
  jetzt: 0,
  "aujourd'hui": 0,
  yesterday: -1,
  gestern: -1,
  hier: -1,
  tomorrow: 1,
  morgen: 1,
  demain: 1,
};

const MONTHS = [
  ['jan', 'janv'],
  ['feb', 'fév', 'fev'],
  ['mar', 'mär', 'maer', 'mrz'],
  ['apr', 'avr'],
  ['may', 'mai'],
  ['jun', 'juin'],
  ['jul', 'juil'],
  ['aug', 'aoû', 'aou'],
  ['sep'],
  ['oct', 'okt'],
  ['nov'],
  ['dec', 'dez', 'déc'],
];

const monthNamed = (name: string) =>
  MONTHS.findIndex(starts => starts.some(start => name.startsWith(start))) + 1;

const dayText = (date: Date) => format(date, 'yyyy-MM-dd');

const oneDay = (year: number, month: number, day: number) => {
  const date = new Date(year, month - 1, day);

  return date.getMonth() === month - 1 && date.getDate() === day ?
      { first: dayText(date), last: dayText(date) }
    : undefined;
};

const oneMonth = (year: number, month: number) => {
  const date = new Date(year, month - 1, 1);

  return month >= 1 && month <= 12 ?
      { first: dayText(date), last: dayText(endOfMonth(date)) }
    : undefined;
};

const fullYear = (year: string) =>
  Number(year.length === 2 ? `20${year}` : year);

export function dayOf(
  text: string,
  now: Date,
  timeZone: string
): Day | undefined {
  const value = text.trim().toLowerCase().replace(/’/g, "'");
  const today = formatInTimeZone(now, timeZone, 'yyyy-MM-dd');

  if (value in RELATIVE) {
    const day = dayText(addDays(new Date(`${today}T12:00`), RELATIVE[value]));

    return { first: day, last: day };
  }

  let found = value.match(/^(\d{4})$/);

  if (found) {
    return { first: `${found[1]}-01-01`, last: `${found[1]}-12-31` };
  }

  found = value.match(/^(\d{4})-(\d{1,2})$/);

  if (found) {
    return oneMonth(Number(found[1]), Number(found[2]));
  }

  found = value.match(/^(\d{1,2})[./](\d{4})$/);

  if (found) {
    return oneMonth(Number(found[2]), Number(found[1]));
  }

  found = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);

  if (found) {
    return oneDay(Number(found[1]), Number(found[2]), Number(found[3]));
  }

  found = value.match(/^(\d{1,2})([./])\s?(\d{1,2})\2\s?(\d{2}|\d{4})$/);

  if (found) {
    return oneDay(fullYear(found[4]), Number(found[3]), Number(found[1]));
  }

  found = value.match(
    /^(?:(\d{1,2})(?:\.|er|st|nd|rd|th)?\s+)?(\p{L}+)\.?\s+(\d{4})$/u
  );

  if (found) {
    const month = monthNamed(found[2]);

    return (
      !month ? undefined
      : found[1] ? oneDay(Number(found[3]), month, Number(found[1]))
      : oneMonth(Number(found[3]), month)
    );
  }

  found = value.match(/^(\p{L}+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/u);

  if (found) {
    const month = monthNamed(found[1]);

    return month ?
        oneDay(Number(found[3]), month, Number(found[2]))
      : undefined;
  }

  if (/^\d{4}-\d{2}-\d{2}[t ]\d{2}:\d{2}/.test(value)) {
    const time = value.toUpperCase().replace(' ', 'T');
    const date =
      /(Z|[+-]\d{2}:?\d{2})$/.test(time) ?
        new Date(time)
      : fromZonedTime(time, timeZone);

    if (isValid(date)) {
      const day = formatInTimeZone(date, timeZone, 'yyyy-MM-dd');

      return { first: day, last: day };
    }
  }

  return undefined;
}

const NOW = ['now', 'jetzt', 'sofort', 'maintenant'];
const WITH_ZONE =
  /^\d{4}-\d{2}-\d{2}[t ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:z|[+-]\d{2}:?\d{2})$/;
const CLOCK =
  /^(\S.{0,38}?)(?:t|,?[ \t]+(?:(?:um|at|à)[ \t]+)?)(\d{1,2})(?:[:.h](\d{2}))?(?::\d{2}(?:\.\d{1,6})?)?(?:[ \t]*(am|pm|uhr|h))?$/;

export function momentOf(
  text: string,
  now: Date,
  timeZone: string
): Date | undefined {
  const value = text.trim().toLowerCase();

  if (NOW.includes(value)) {
    return now;
  }

  if (WITH_ZONE.test(value)) {
    const date = new Date(value.toUpperCase().replace(' ', 'T'));

    return isValid(date) ? date : undefined;
  }

  const [, dayPart, hours, minutes, suffix] = value.match(CLOCK) ?? [];
  const day = dayPart && dayOf(dayPart, now, timeZone);
  const isTwelveHours = suffix === 'am' || suffix === 'pm';
  const hour =
    isTwelveHours ?
      (Number(hours) % 12) + (suffix === 'pm' ? 12 : 0)
    : Number(hours);

  if (
    !day ||
    day.first !== day.last ||
    !(minutes || suffix) ||
    (isTwelveHours && !(Number(hours) >= 1 && Number(hours) <= 12)) ||
    hour > 23 ||
    Number(minutes ?? 0) > 59
  ) {
    return undefined;
  }

  const clock = `${String(hour).padStart(2, '0')}:${minutes ?? '00'}`;
  const moment = fromZonedTime(`${day.first}T${clock}:00`, timeZone);

  if (
    formatInTimeZone(moment, timeZone, 'yyyy-MM-dd HH:mm') !==
    `${day.first} ${clock}`
  ) {
    throw new OperationRefused(
      `There is no ${clock} on ${day.first}: the clock is put forward then. Ask the person which time they mean.`
    );
  }

  return moment;
}

export function rangeOf(
  { from, to }: { from?: string; to?: string },
  now: Date,
  timeZone: string
): DayRange {
  const read = (text: string | undefined) => {
    if (!text?.trim()) {
      return undefined;
    }

    const day = dayOf(text, now, timeZone);

    if (!day) {
      throw new OperationRefused(
        `"${text.slice(0, 40)}" is not a date. Write a day as 2026-11-03, a month as 2026-11 or a year as 2026.`
      );
    }

    return day;
  };
  const firstDay = read(from)?.first;
  const lastDay = read(to)?.last;

  if (firstDay && lastDay && lastDay < firstDay) {
    throw new OperationRefused(
      `\`from\` (${firstDay}) is after \`to\` (${lastDay}). Swap them.`
    );
  }

  return {
    ...(firstDay && {
      firstDay,
      from: fromZonedTime(`${firstDay}T00:00:00`, timeZone),
    }),
    ...(lastDay && {
      lastDay,
      before: fromZonedTime(
        `${dayText(addDays(new Date(`${lastDay}T12:00`), 1))}T00:00:00`,
        timeZone
      ),
    }),
  };
}

export const localTime = (
  value: Date | string | null | undefined,
  timeZone: string
) =>
  value ?
    formatInTimeZone(new Date(value), timeZone, "yyyy-MM-dd'T'HH:mmxxx")
  : undefined;

export const clockTime = (value: Date, timeZone: string) =>
  formatInTimeZone(value, timeZone, 'yyyy-MM-dd HH:mm');
