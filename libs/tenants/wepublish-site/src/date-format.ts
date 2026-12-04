import { format, isSameDay, isSameMonth, isSameYear } from 'date-fns';
import { de, enGB, fr } from 'date-fns/locale';
import { toZonedTime } from 'date-fns-tz';
import i18next from 'i18next';

// How each language writes dates and times (French as in Switzerland: "13h30")
const styles = {
  de: {
    locale: de,
    date: 'd. MMMM yyyy',
    // Dates of articles keep the leading zero of the day: "09. April 2026"
    paddedDate: 'dd. MMMM yyyy',
    dateTime: (date: string, time: string) => `${date} um ${time}`,
    clock: 'HH:mm',
    day: 'EEEE, d. MMMM yyyy',
    dayOfMonth: 'd.',
    dayMonth: 'd. MMMM',
    time: (hours: string, minutes?: string) =>
      minutes ? `${hours}.${minutes}` : hours,
    hours: (times: string) => `${times} Uhr`,
  },
  fr: {
    locale: fr,
    date: 'd MMMM yyyy',
    paddedDate: 'd MMMM yyyy',
    dateTime: (date: string, time: string) => `${date} à ${time}`,
    clock: "HH'h'mm",
    day: 'EEEE d MMMM yyyy',
    dayOfMonth: 'd',
    dayMonth: 'd MMMM',
    time: (hours: string, minutes?: string) =>
      minutes ? `${hours}h${minutes}` : `${hours}h`,
    hours: (times: string) => times,
  },
  en: {
    locale: enGB,
    date: 'd MMMM yyyy',
    paddedDate: 'd MMMM yyyy',
    dateTime: (date: string, time: string) => `${date} at ${time}`,
    clock: 'HH:mm',
    day: 'EEEE, d MMMM yyyy',
    dayOfMonth: 'd',
    dayMonth: 'd MMMM',
    time: (hours: string, minutes?: string) => `${hours}:${minutes ?? '00'}`,
    hours: (times: string) => times,
  },
};

/**
 * The language of the page, which the app keeps in sync with the route. The
 * date-fns locale is always passed explicitly, the app pins its default to German.
 */
const currentStyle = () =>
  styles[i18next.language as keyof typeof styles] ?? styles.de;

/** The site shows every time as it is in Switzerland, wherever it is rendered */
export const siteTimeZone = 'Europe/Zurich';

/**
 * The moment as Swiss wall-clock time: hours, days and months of the result
 * are those in Switzerland, also on a server running in UTC.
 */
export const inSwissTime = (date: Date) => toZonedTime(date, siteTimeZone);

const isWallClockMidnight = (date: Date) =>
  !date.getHours() && !date.getMinutes();

/** Whether the moment is midnight in Switzerland (an event of whole days) */
export const isMidnight = (date: Date) =>
  isWallClockMidnight(inSwissTime(date));

/**
 * A date as the design writes it: "09. April 2026 um 15:30", in French
 * "9 avril 2026 à 15h30", without the time "09. April 2026".
 */
export const formatDate = (moment: Date, includeTime = true) => {
  const style = currentStyle();
  const date = inSwissTime(moment);
  const day = format(date, style.paddedDate, { locale: style.locale });

  return includeTime ?
      style.dateTime(day, format(date, style.clock, { locale: style.locale }))
    : day;
};

/**
 * The date of an event as the design writes it, in German
 * "Mittwoch, 18. November 2026, 13.30–15 Uhr" on one day and
 * "17.–19. Oktober 2026" over several days, in French
 * "mercredi 18 novembre 2026, 13h30–15h" and "17–19 octobre 2026".
 */
export const formatDateRange = (from: Date, to?: Date | null) => {
  const style = currentStyle();
  const start = inSwissTime(from);
  const end = to ? inSwissTime(to) : to;
  const formatIn = (date: Date, pattern: string) =>
    format(date, pattern, { locale: style.locale });
  const formatTime = (date: Date) =>
    style.time(
      formatIn(date, 'H'),
      date.getMinutes() ? formatIn(date, 'mm') : undefined
    );

  if (!end || isSameDay(start, end)) {
    const day = formatIn(start, style.day);

    if (isWallClockMidnight(start)) {
      return day;
    }

    return end ?
        `${day}, ${style.hours(`${formatTime(start)}–${formatTime(end)}`)}`
      : `${day}, ${style.hours(formatTime(start))}`;
  }

  if (isSameMonth(start, end)) {
    return `${formatIn(start, style.dayOfMonth)}–${formatIn(end, style.date)}`;
  }

  if (isSameYear(start, end)) {
    return `${formatIn(start, style.dayMonth)} – ${formatIn(end, style.date)}`;
  }

  return `${formatIn(start, style.date)} – ${formatIn(end, style.date)}`;
};
