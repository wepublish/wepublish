import type { FeaturesService } from '@wepublish/features/api';
import type { PrintIssueStartService } from '../print-issue-start.service';
import { FirstPrintIssueDataloader } from './first-print-issue.dataloader';
import { SubscriptionFirstPrintIssueResolver } from './first-print-issue.resolver';

const issues = [
  {
    id: 'i117',
    label: '#117',
    title: 'Projekt Profi',
    issueDate: '2026-11-01',
  },
  { id: 'i118', label: '#118', title: null, issueDate: '2026-12-23' },
];

const make = (enabled = true) => {
  const features = { isEnabled: vi.fn(async () => enabled) };
  const start = { issues: vi.fn(async () => issues) };
  const resolver = new SubscriptionFirstPrintIssueResolver(
    features as unknown as FeaturesService,
    new FirstPrintIssueDataloader(start as unknown as PrintIssueStartService)
  );

  return { resolver, start };
};

const subscription = (
  firstPrintIssueId: string | null,
  firstPrintIssueAfter = false,
  firstPrintIssueFrom: Date | null = null
) =>
  ({ firstPrintIssueId, firstPrintIssueAfter, firstPrintIssueFrom }) as never;

describe('subscription firstPrintIssue', () => {
  it('names the issue the subscription starts with', async () => {
    const { resolver } = make();

    expect(await resolver.firstPrintIssue(subscription('i117'))).toEqual({
      issue: issues[0],
      after: null,
    });
    expect(await resolver.firstPrintIssue(subscription('i117', true))).toEqual({
      issue: issues[1],
      after: null,
    });
    expect(await resolver.firstPrintIssue(subscription('i118', true))).toEqual({
      issue: null,
      after: issues[1],
    });
  });

  it('reads the issues once for a page of subscriptions', async () => {
    const { resolver, start } = make();

    await Promise.all(
      [
        subscription('i117'),
        subscription('i117', true),
        subscription('i117'),
        subscription('i118'),
      ].map(parent => resolver.firstPrintIssue(parent))
    );

    expect(start.issues).toHaveBeenCalledTimes(1);
  });

  it('answers nothing, and reads nothing, without a stored issue or without the print export', async () => {
    const without = make();
    expect(
      await without.resolver.firstPrintIssue(subscription(null))
    ).toBeNull();
    expect(without.start.issues).not.toHaveBeenCalled();

    const off = make(false);
    expect(await off.resolver.firstPrintIssue(subscription('i117'))).toBeNull();
    expect(off.start.issues).not.toHaveBeenCalled();
  });

  it('still answers the day the copies count from, for clients that read it', async () => {
    const { resolver } = make();

    expect(await resolver.firstPrintIssueFrom(subscription('i117'))).toEqual(
      new Date('2026-11-01T00:00:00.000Z')
    );
    expect(
      await resolver.firstPrintIssueFrom(subscription('i117', true))
    ).toEqual(new Date('2026-11-02T00:00:00.000Z'));
    expect(await resolver.firstPrintIssueFrom(subscription(null))).toBeNull();
  });

  it('answers a day stored by the old code while the subscription names no issue', async () => {
    const { resolver, start } = make();
    const day = new Date('2026-10-14T00:00:00.000Z');

    expect(
      await resolver.firstPrintIssueFrom(subscription(null, false, day))
    ).toEqual(day);
    expect(start.issues).not.toHaveBeenCalled();
  });

  it('answers no day without the print export', async () => {
    const { resolver, start } = make(false);

    expect(await resolver.firstPrintIssueFrom(subscription('i117'))).toBeNull();
    expect(
      await resolver.firstPrintIssueFrom(
        subscription(null, false, new Date('2026-10-14T00:00:00.000Z'))
      )
    ).toBeNull();
    expect(start.issues).not.toHaveBeenCalled();
  });
});
