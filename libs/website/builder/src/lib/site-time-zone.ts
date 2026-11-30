import { useSyncExternalStore } from 'react';

// The server can't know the visitor's zone. It and the hydration pass render
// in the newsroom's zone so the HTML matches, then React re-renders in the
// browser's zone.
export const SITE_TIME_ZONE = 'Europe/Zurich';

const subscribe = () => () => undefined;
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const siteTimeZone = () => SITE_TIME_ZONE;

export const useTimeZone = () =>
  useSyncExternalStore(subscribe, browserTimeZone, siteTimeZone);

// en-CA formats as yyyy-mm-dd
const calendarDay = (date: Date, timeZone: string) =>
  date.toLocaleDateString('en-CA', { timeZone });

export const isSameDayInTimeZone = (a: Date, b: Date, timeZone: string) =>
  calendarDay(a, timeZone) === calendarDay(b, timeZone);
