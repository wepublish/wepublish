import { NewsletterListLockedDisplay } from '@wepublish/editor/api';

import { newsletterListFixture } from '../../testing/newsletter-mocks';
import {
  fromNewsletterList,
  newsletterListSchema,
  newsletterListTitleParams,
  toNewsletterListVariables,
} from './newsletter-list.schema';

const publicList = {
  name: 'Morgenbriefing',
  slug: 'morgenbriefing',
  description: '',
  active: true,
  requiresSubscription: false,
  anyMemberPlan: false,
  memberPlanIds: [],
  autoSubscribe: true,
  lockedDisplay: NewsletterListLockedDisplay.Teaser,
  lockedText: '',
  lockedLinkUrl: '',
};

const accessIssues = async (values: object) => {
  const result = await newsletterListSchema.safeParseAsync(values);

  return result.success ?
      []
    : result.error.issues
        .filter(({ path }) => path[0] === 'memberPlanIds')
        .map(({ message }) => message);
};

describe('newsletterListSchema', () => {
  it('requires a member plan for a list only subscribers get', async () => {
    expect(
      await accessIssues({ ...publicList, requiresSubscription: true })
    ).toEqual(['newsletter.form.memberPlansRequired']);
  });

  it('accepts a subscriber-only list open to any active subscription', async () => {
    expect(
      await accessIssues({
        ...publicList,
        requiresSubscription: true,
        anyMemberPlan: true,
      })
    ).toEqual([]);
  });

  it('accepts a subscriber-only list with a member plan', async () => {
    expect(
      await accessIssues({
        ...publicList,
        requiresSubscription: true,
        memberPlanIds: ['plan-a'],
      })
    ).toEqual([]);
  });

  it('accepts a public list without member plans', async () => {
    expect(await accessIssues(publicList)).toEqual([]);
  });
});

describe('fromNewsletterList', () => {
  it('keeps the ids of the member plans', () => {
    expect(
      fromNewsletterList(
        newsletterListFixture({
          requiresSubscription: true,
          memberPlans: [
            { __typename: 'MemberPlan', id: 'plan-a', name: 'Jahresabo' },
          ],
        })
      )
    ).toEqual({
      name: 'Morgenbriefing',
      slug: 'morgenbriefing',
      description: null,
      active: true,
      requiresSubscription: true,
      anyMemberPlan: false,
      memberPlanIds: ['plan-a'],
      autoSubscribe: true,
      lockedDisplay: NewsletterListLockedDisplay.Teaser,
      lockedText: null,
      lockedLinkUrl: null,
    });
  });
});

describe('toNewsletterListVariables', () => {
  it('sends empty texts as null', () => {
    expect(toNewsletterListVariables(publicList)).toEqual({
      ...publicList,
      description: null,
      lockedText: null,
      lockedLinkUrl: null,
    });
  });
});

describe('newsletterListTitleParams', () => {
  it('names the list, or a placeholder while it loads', () => {
    expect(newsletterListTitleParams({ name: 'Morgenbriefing' })).toEqual({
      list: 'Morgenbriefing',
    });
    expect(newsletterListTitleParams({ name: '' })).toEqual({ list: '…' });
  });
});
