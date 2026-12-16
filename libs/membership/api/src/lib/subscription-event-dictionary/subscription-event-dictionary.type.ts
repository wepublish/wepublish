import { PaymentPeriodicity, SubscriptionEvent } from '@prisma/client';

export type Store = {
  defaultFlow: Action[];
  customFlow: StoreMemberPlan;
};

export type StoreMemberPlan = {
  [key: string]: StorePaymentMethode;
};

type StorePaymentMethode = {
  [key: string]: StorePeriodicites;
};

type StorePeriodicites = {
  [key in PaymentPeriodicity]?: StoreAutoRenewal;
};

type StoreAutoRenewal = {
  [key: string]: Action[];
};

export type Action = {
  type: SubscriptionEvent;
  daysAwayFromEnding: number | null;
  mailTemplateId: string | null;
  /** Users in letter mode get this event printed instead of mailed. */
  sendAsLetter: boolean;
  /**
   * RENEWAL_FAILED only: the message is repeated every so many days while the
   * nightly charge keeps failing, by email and by letter. Null sends it once
   * per invoice.
   */
  mailRepeatDays: number | null;
  letterRepeatDays: number | null;
};

/** The template an event of a subscription uses, and whether it prints. */
export type TemplateAction = Pick<Action, 'sendAsLetter'> & {
  mailTemplateId: string;
};

export type LookupActionInput = {
  memberplanId: string;
  paymentMethodId: string;
  periodicity: PaymentPeriodicity;
  autorenwal: boolean;
  /** Whether the subscription is a legacy one, see `isLegacySubscription`. */
  legacy: boolean;
  daysAwayFromEnding?: number;

  events?: SubscriptionEvent[];
};
