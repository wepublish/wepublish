import { Subscription } from '@prisma/client';

/**
 * Lets another module add a column to the subscription export the membership
 * library can't fill itself (e.g. the printed issue a subscription starts
 * with). `values` returns one value per subscription, in the order given;
 * `null` declines (e.g. its feature is off) and the column is left out.
 */
export const SUBSCRIPTION_CSV_COLUMNS = Symbol('SUBSCRIPTION_CSV_COLUMNS');

export type SubscriptionCsvColumn = {
  header: string;
  values(subscriptions: Subscription[]): Promise<string[] | null>;
};
