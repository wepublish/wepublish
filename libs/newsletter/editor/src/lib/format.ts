import type { TFunction } from 'i18next';
import { durationOf } from './send';

/**
 * Swiss formats in the UI's language: «8’412» and «Di., 15.12., 02:25» in
 * German, the same grouping in English, French spacing in French.
 */
const localeOf = (language?: string) => `${(language || 'de').slice(0, 2)}-CH`;

export const formatCount = (count: number, language?: string) =>
  new Intl.NumberFormat(localeOf(language)).format(count);

/** A rate from the API (a fraction, null without a denominator) as «41.3%». */
export const formatRate = (
  rate: number | null | undefined,
  language?: string,
  digits = 1
) =>
  rate === null || rate === undefined ?
    '—'
  : new Intl.NumberFormat(localeOf(language), {
      style: 'percent',
      maximumFractionDigits: digits,
    }).format(rate);

export const formatDateTime = (date: Date | string, language?: string) =>
  new Intl.DateTimeFormat(localeOf(language), {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(date));

export const formatTime = (date: Date | string, language?: string) =>
  new Intl.DateTimeFormat(localeOf(language), {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(date));

/** «8 Std. 25 Min.», «8 Std.», «25 Min.» */
export function durationText(t: TFunction, hours: number) {
  const duration = durationOf(hours);

  if (!duration.hours) {
    return t('newsletter.send.durationMinutes', { minutes: duration.minutes });
  }

  if (!duration.minutes) {
    return t('newsletter.send.durationHours', { hours: duration.hours });
  }

  return t('newsletter.send.duration', duration);
}
