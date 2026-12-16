import { addDays, subDays } from 'date-fns';
import {
  MergeContext,
  MergeSubscription,
  toMergeContext,
} from './merge-context';
import {
  evaluateMergeField,
  mergeExpressionError,
  NEWSLETTER_MERGE_OPTIONS,
  SYNC_MERGE_OPTIONS,
} from './merge-field-evaluator';

const now = new Date('2026-12-14T10:00:00Z');

const user = {
  id: 'user-1',
  email: 'jane@example.com',
  firstName: 'Jane',
  name: 'Doe',
};

const subscription = (
  overrides: Partial<MergeSubscription> = {}
): MergeSubscription => ({
  id: 'sub-1',
  memberPlanID: 'plan-a',
  confirmed: true,
  paidUntil: addDays(now, 100),
  startsAt: subDays(now, 10),
  autoRenew: true,
  memberPlan: { slug: 'abo-a' },
  paymentMethod: { slug: 'stripe', gracePeriod: 0 },
  deactivation: null,
  replacesSubscriptionID: null,
  ...overrides,
});

const contextOf = (
  userOverrides: Partial<typeof user> = {},
  subscriptions: MergeSubscription[] = []
): MergeContext =>
  toMergeContext({ ...user, ...userOverrides }, subscriptions, now);

describe('evaluateMergeField', () => {
  describe.each([
    ['the sync', SYNC_MERGE_OPTIONS, 'Unbekannt'],
    ['a newsletter', NEWSLETTER_MERGE_OPTIONS, ''],
  ])('for %s', (_, options, empty) => {
    const evaluate = (expression: string, context: MergeContext) =>
      evaluateMergeField(expression, context, { ...options, now });

    it.each([
      ['user.firstName', {}, 'Jane'],
      ['user.firstName', { firstName: '' }, empty],
      ['user.firstName', { firstName: null as unknown as string }, empty],
      ['user.firstName', { firstName: '  Jane  ' }, 'Jane'],
      ['user.name', {}, 'Doe'],
      ['user.name', { name: '' }, empty],
      ['user.id', {}, 'user-1'],
      ['static:Hallo', {}, 'Hallo'],
      ['static:a:b', {}, 'a:b'],
      ['unknown', {}, ''],
    ])('evaluates %s of %o', (expression, userOverrides, expected) => {
      expect(evaluate(expression, contextOf(userOverrides))).toBe(expected);
    });

    it.each([
      ['active_abo', [], ''],
      ['active_abo', [subscription()], '1'],
      [
        'active_abo',
        [
          subscription({
            paidUntil: subDays(now, 1),
            deactivation: { id: 'd' },
          }),
        ],
        '-1',
      ],
      ['slug:equals:abo-a', [subscription()], '1'],
      ['slug:equals:abo-b', [subscription()], ''],
      ['slug:contains:abo', [subscription()], '1'],
      ['slug:contains_any:x, abo-a', [subscription()], '1'],
      [
        'slug:equals:abo-a',
        [subscription({ paidUntil: subDays(now, 100) })],
        '-1',
      ],
      [
        'active_abo_with_payment:bexio:30',
        [
          subscription({
            paidUntil: subDays(now, 5),
            deactivation: { id: 'd' },
            paymentMethod: { slug: 'bexio', gracePeriod: 0 },
          }),
        ],
        '1',
      ],
      [
        'retarget:45',
        [
          subscription({
            paidUntil: subDays(now, 5),
            deactivation: { id: 'd' },
          }),
        ],
        '1',
      ],
      ['retarget:45', [subscription()], ''],
    ])('evaluates %s', (expression, subscriptions, expected) => {
      expect(evaluate(expression, contextOf({}, subscriptions))).toBe(expected);
    });

    it('takes the first non-empty expression of a pipe', () => {
      expect(evaluate('active_abo|static:none', contextOf())).toBe('none');
    });
  });

  it('keeps the sync quirk: a pipe never reaches user.name after an empty first name', () => {
    expect(
      evaluateMergeField(
        'user.firstName|user.name',
        contextOf({ firstName: '' }),
        { ...SYNC_MERGE_OPTIONS, now }
      )
    ).toBe('Unbekannt');
  });

  it('lets a newsletter pipe fall through to user.name after an empty first name', () => {
    expect(
      evaluateMergeField(
        'user.firstName|user.name',
        contextOf({ firstName: '' }),
        { ...NEWSLETTER_MERGE_OPTIONS, now }
      )
    ).toBe('Doe');
  });

  it('gives a newsletter an empty value when every part of a pipe is empty', () => {
    expect(
      evaluateMergeField(
        'user.firstName|user.name',
        contextOf({ firstName: '', name: '' }),
        { ...NEWSLETTER_MERGE_OPTIONS, now }
      )
    ).toBe('');
  });
});

describe('toMergeContext', () => {
  it('takes the subscription that runs longest as the current one', () => {
    const short = subscription({ id: 'short', paidUntil: addDays(now, 5) });
    const long = subscription({ id: 'long', paidUntil: addDays(now, 50) });

    const context = toMergeContext(user, [short, long], now);

    expect(context.currentSubscription?.id).toBe('long');
    expect(context.lastSubscription?.id).toBe('long');
  });

  it('has no current subscription once the last one was deactivated and ran out', () => {
    const ended = subscription({
      paidUntil: subDays(now, 1),
      deactivation: { id: 'd' },
    });

    const context = toMergeContext(user, [ended], now);

    expect(context.currentSubscription).toBeUndefined();
    expect(context.lastSubscription?.id).toBe('sub-1');
  });
});

describe('mergeExpressionError', () => {
  it.each([
    'user.firstName',
    'user.firstName|user.name',
    'user.id',
    'slug:equals:jahresabo',
    'slug:contains_any:abo,spende',
    'active_abo',
    'active_abo_with_payment:bexio:30',
    'active_abo_with_payment:bexio',
    'retarget',
    'retarget:60',
    'static:Hallo: Welt',
  ])('accepts %s', expression => {
    expect(mergeExpressionError(expression)).toBeUndefined();
  });

  it.each([
    ['', 'Der Ausdruck ist leer'],
    ['user.firstname', 'Unbekannter Ausdruck «user.firstname»'],
    ['user.firstName|', 'Ein Teil des Ausdrucks ist leer'],
    [
      'slug:starts:abo',
      '«slug:starts:abo»: erwartet slug:equals, slug:contains oder slug:contains_any mit einem Wert',
    ],
    [
      'slug:equals:',
      '«slug:equals:»: erwartet slug:equals, slug:contains oder slug:contains_any mit einem Wert',
    ],
    [
      'retarget:bald',
      '«retarget:bald»: die Anzahl Tage muss eine ganze Zahl sein',
    ],
    [
      'active_abo_with_payment',
      '«active_abo_with_payment»: erwartet active_abo_with_payment:<Zahlungsmethode>[:<Tage>]',
    ],
    [
      'active_abo_with_payment:bexio:x',
      '«active_abo_with_payment:bexio:x»: die Anzahl Tage muss eine ganze Zahl sein',
    ],
  ])('refuses %j', (expression, message) => {
    expect(mergeExpressionError(expression)).toBe(message);
  });
});
