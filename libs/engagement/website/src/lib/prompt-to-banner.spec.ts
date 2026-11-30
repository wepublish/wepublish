import {
  mockAnnouncementPrompt,
  mockEngagementAction,
} from '@wepublish/mocks/website';
import {
  BannerActionRole,
  EngagementActionRole,
  EngagementActionType,
} from '@wepublish/website/api';
import { TFunction } from 'i18next';
import { promptToBanner } from './prompt-to-banner';

const t = ((key: string) => `t:${key}`) as unknown as TFunction;

describe('promptToBanner', () => {
  it('maps a banner prompt onto the fragment the Banner component reads', () => {
    expect(
      promptToBanner(
        mockAnnouncementPrompt({
          delaySeconds: 3,
          hideForMinutes: 60,
          dismissible: false,
          collapsible: true,
          cta: 'Join now',
          actions: [
            mockEngagementAction(),
            mockEngagementAction({
              id: 'login',
              type: EngagementActionType.Login,
              label: '',
              url: '',
              role: EngagementActionRole.Cancel,
            }),
          ],
        }),
        t,
        { login: '/login', signup: '/signup', membership: '/mitmachen' }
      )
    ).toEqual({
      __typename: 'Banner',
      id: 'announcement-1',
      title: 'Our annual crowdfunding',
      text: 'Help us reach 1000 members.',
      cta: 'Join now',
      collapsible: true,
      html: null,
      embedUrl: null,
      delay: 3,
      hideForMinutes: 60,
      showOnArticles: true,
      showOnPages: [],
      image: null,
      actions: [
        {
          __typename: 'BannerAction',
          id: 'action-1',
          label: 'Subscribe to our newsletter',
          url: 'https://example.com/newsletter',
          style: '',
          role: BannerActionRole.Primary,
        },
        {
          __typename: 'BannerAction',
          id: 'login',
          label: 't:engagement.action.LOGIN',
          url: '/login',
          style: '',
          role: BannerActionRole.Cancel,
        },
      ],
    });
  });

  it('leaves out the texts a block template replaces', () => {
    expect(
      promptToBanner(
        mockAnnouncementPrompt({
          cta: 'Join now',
          html: '<p>Own markup</p>',
          blockTemplate: {
            __typename: 'BlockTemplate',
            id: 'template-1',
            name: 'Crowdfunding box',
            blocks: [],
          },
        }),
        t,
        { login: '/login', signup: '/signup', membership: '/mitmachen' }
      )
    ).toMatchObject({
      title: 'Our annual crowdfunding',
      text: '',
      cta: null,
      html: null,
      embedUrl: null,
      image: null,
    });
  });
});
