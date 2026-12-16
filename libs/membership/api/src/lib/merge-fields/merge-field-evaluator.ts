import { isWithinInterval, subDays } from 'date-fns';
import {
  MergeContext,
  MergeSubscription,
  toMergeContext,
} from './merge-context';

export type MergeFieldOptions = {
  /**
   * What user.firstName and user.name give for an empty value. The sync writes
   * «Unbekannt» into the Mailchimp column; a newsletter wants '' so that a
   * pipe reaches its next expression and a field reaches its fallback.
   */
  emptyName: string;
  now?: Date;
};

export const SYNC_MERGE_OPTIONS: MergeFieldOptions = { emptyName: 'Unbekannt' };
export const NEWSLETTER_MERGE_OPTIONS: MergeFieldOptions = { emptyName: '' };

/**
 * Maximum time a subscription whose paidUntil has elapsed is still considered
 * to be in a grace / renewal-in-progress period. Once this window expires the
 * subscription is treated as definitively ended even if autoRenew is still
 * true and no deactivation exists.
 */
export const GRACE_PERIOD_MS = 45 * 24 * 60 * 60 * 1000;

// Temporary: excluded from active_abo and retarget.
const EXCLUDED_SLUGS = ['spende-gastro-brief', 'spende-stadtratbrief'];

export const isSubscriptionActive = (
  sub: Pick<MergeSubscription, 'deactivation' | 'paidUntil'>,
  now: Date
): boolean => {
  if (sub.deactivation && (!sub.paidUntil || sub.paidUntil <= now)) {
    return false;
  }

  if (!sub.paidUntil) {
    return true;
  }

  if (sub.paidUntil > now) {
    return true;
  }

  return now.getTime() - sub.paidUntil.getTime() <= GRACE_PERIOD_MS;
};

const isWithinLastXDays = (date: Date, days: number, now: Date): boolean => {
  try {
    return isWithinInterval(date, { start: subDays(now, days), end: now });
  } catch {
    return false;
  }
};

/**
 * Evaluates a merge-field expression:
 * - "user.firstName", "user.name", "user.id"
 * - "slug:equals|contains|contains_any:value" - "1" if a matching
 *   subscription is active, "-1" if one exists, "" otherwise
 * - "active_abo" - "1" if subscribed, "-1" if previously, "" if never
 * - "active_abo_with_payment:method:days" - like active_abo, and "1" if the
 *   last subscription has the payment method and paidUntil within N days
 * - "retarget:days" - "1" if last subscription paidUntil within N days,
 *   "-1" if currently subscribed but was previously retargetable or if the
 *   retarget window has elapsed, "" if no subscription ever
 * - "static:value" - always the given value
 * - "a|b" - the first non-empty one
 */
export const evaluateMergeField = (
  expression: string,
  context: MergeContext,
  options: MergeFieldOptions
): string => {
  if (expression.includes('|')) {
    for (const part of expression.split('|')) {
      const result = evaluateSingle(part.trim(), context, options);

      if (result !== '') {
        return result;
      }
    }

    return '';
  }

  return evaluateSingle(expression, context, options);
};

const evaluateSingle = (
  expression: string,
  context: MergeContext,
  { emptyName, now = new Date() }: MergeFieldOptions
): string => {
  const parts = expression.split(':');
  const type = parts[0];

  let data = context;

  if (type === 'active_abo' || type === 'retarget') {
    data = toMergeContext(
      context.user,
      context.subscriptions.filter(
        s => !EXCLUDED_SLUGS.includes(s.memberPlan.slug)
      ),
      now
    );
  }

  switch (type) {
    case 'user.firstName':
      return (data.user.firstName || emptyName).trim();

    case 'user.name':
      return (data.user.name || emptyName).trim();

    case 'user.id':
      return data.user.id;

    case 'slug': {
      const op = parts[1];
      const value = parts.slice(2).join(':');

      const matches = (slug: string | undefined): boolean => {
        if (!slug) {
          return false;
        }

        if (op === 'equals') {
          return slug === value;
        }

        if (op === 'contains') {
          return slug.includes(value);
        }

        if (op === 'contains_any') {
          return value.split(',').some(v => slug.includes(v.trim()));
        }

        return false;
      };

      const matching = data.subscriptions.filter(s =>
        matches(s.memberPlan.slug)
      );

      if (matching.some(s => isSubscriptionActive(s, now))) {
        return '1';
      }

      return matching.length > 0 ? '-1' : '';
    }

    case 'active_abo': {
      if (data.currentSubscription) {
        return '1';
      }

      return data.subscriptions.length > 0 ? '-1' : '';
    }

    case 'active_abo_with_payment': {
      const paymentSlug = parts[1];
      const days = parseInt(parts[2] ?? '30', 10);

      if (data.currentSubscription) {
        return '1';
      }

      if (
        paymentSlug &&
        data.lastSubscription?.paymentMethod.slug === paymentSlug &&
        data.lastSubscription?.paidUntil &&
        isWithinLastXDays(data.lastSubscription.paidUntil, days, now)
      ) {
        return '1';
      }

      return data.subscriptions.length > 0 ? '-1' : '';
    }

    case 'retarget': {
      const days = parseInt(parts[1] ?? '45', 10);

      if (data.currentSubscription) {
        const hasPast = data.subscriptions.some(
          s => s !== data.currentSubscription
        );

        return hasPast ? '-1' : '';
      }

      if (
        data.lastSubscription?.paidUntil &&
        isWithinLastXDays(data.lastSubscription.paidUntil, days, now)
      ) {
        return '1';
      }

      return data.subscriptions.length > 0 ? '-1' : '';
    }

    case 'static':
      return parts.slice(1).join(':');

    default:
      return '';
  }
};

const DAYS = /^\d+$/;
const SLUG_OPERATORS = ['equals', 'contains', 'contains_any'];

function singleExpressionError(expression: string): string | undefined {
  const parts = expression.split(':');
  const [type] = parts;

  switch (type) {
    case 'user.firstName':
    case 'user.name':
    case 'user.id':
    case 'active_abo':
      return parts.length === 1 ?
          undefined
        : `Unbekannter Ausdruck «${expression}»`;
    case 'static':
      return undefined;
    case 'slug':
      return SLUG_OPERATORS.includes(parts[1]) && parts.slice(2).join(':') ?
          undefined
        : `«${expression}»: erwartet slug:equals, slug:contains oder slug:contains_any mit einem Wert`;
    case 'retarget':
      return parts.length === 1 || (parts.length === 2 && DAYS.test(parts[1])) ?
          undefined
        : `«${expression}»: die Anzahl Tage muss eine ganze Zahl sein`;
    case 'active_abo_with_payment':
      if (!parts[1]) {
        return `«${expression}»: erwartet active_abo_with_payment:<Zahlungsmethode>[:<Tage>]`;
      }

      return parts.length === 2 || (parts.length === 3 && DAYS.test(parts[2])) ?
          undefined
        : `«${expression}»: die Anzahl Tage muss eine ganze Zahl sein`;
    default:
      return `Unbekannter Ausdruck «${expression}»`;
  }
}

/**
 * Why an expression would give nothing for everyone, or nothing when it is
 * fine. `evaluateMergeField` returns '' for anything it does not know, so a
 * typo would otherwise fill a field with its fallback for good.
 */
export const mergeExpressionError = (
  expression: string
): string | undefined => {
  if (!expression.trim()) {
    return 'Der Ausdruck ist leer';
  }

  for (const part of expression.split('|')) {
    if (!part.trim()) {
      return 'Ein Teil des Ausdrucks ist leer';
    }

    const error = singleExpressionError(part.trim());

    if (error) {
      return error;
    }
  }

  return undefined;
};
