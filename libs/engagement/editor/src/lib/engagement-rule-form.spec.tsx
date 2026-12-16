import type { MockLink } from '@apollo/client/testing';
import { screen, waitFor, within } from '@testing-library/react';
import {
  BlockTemplateListDocument,
  CreateEngagementRuleDocument,
  CreateEngagementRuleMutationVariables,
  EngagementActionRole,
  EngagementActionType,
  EngagementAudience,
  EngagementEnforcement,
  EngagementGoal,
  EngagementPlacement,
  EngagementRuleDocument,
  EngagementRulesDocument,
  FullEngagementRuleFragment,
  NewsletterSignupProblem,
  NewsletterSignupProblemDocument,
  UpdateEngagementRuleDocument,
} from '@wepublish/editor/api';
import {
  formSectionOf,
  getFieldByLabel,
  memberPlanFixture,
  memberPlanListMock,
  pageListMock,
  renderFormRoutes,
} from '@wepublish/form/editor/testing';
import { AuthContext } from '@wepublish/ui/editor';
import type { ReactNode } from 'react';
import { CreateEngagementRule } from './create-engagement-rule';
import {
  EditEngagementRule,
  EngagementRuleEditForm,
} from './edit-engagement-rule';
import { EngagementRuleCreateForm } from './engagement-rule-create-form';

const action = (
  overrides: Partial<
    FullEngagementRuleFragment['stages'][number]['actions'][number]
  > = {}
) => ({
  __typename: 'EngagementAction' as const,
  id: 'action-1',
  type: EngagementActionType.Url,
  label: 'Give',
  url: 'https://example.com',
  style: '',
  role: EngagementActionRole.Primary,
  ...overrides,
});

const stage = (
  overrides: Partial<FullEngagementRuleFragment['stages'][number]> = {}
): FullEngagementRuleFragment['stages'][number] => ({
  __typename: 'EngagementStage',
  id: 'stage-1',
  afterArticles: 0,
  placement: EngagementPlacement.Banner,
  enforcement: EngagementEnforcement.Soft,
  requirement: null,
  previewBlocks: null,
  dismissible: true,
  collapsible: false,
  hideForMinutes: 1440,
  delaySeconds: 0,
  title: 'Help us',
  text: null,
  cta: null,
  description: null,
  html: null,
  embedUrl: null,
  imageId: null,
  blockTemplateId: null,
  image: null,
  actions: [action()],
  ...overrides,
});

const ruleFixture = (
  overrides: Partial<FullEngagementRuleFragment> = {}
): FullEngagementRuleFragment => ({
  __typename: 'EngagementRule',
  id: 'rule-1',
  createdAt: '2026-01-01T00:00:00.000Z',
  modifiedAt: '2026-01-01T00:00:00.000Z',
  name: 'Crowdfunding',
  goal: EngagementGoal.Announcement,
  active: true,
  priority: 0,
  version: 1,
  audiences: [],
  excludedAudiences: [],
  audienceUtm: [],
  audienceMemberPlanIds: [],
  showOnArticles: true,
  showOnPageIds: [],
  includePeeredArticles: false,
  meterWindowDays: null,
  stages: [stage()],
  ...overrides,
});

const session = {
  session: {
    sessionRoles: [
      {
        permissions: [
          'CAN_CREATE_ENGAGEMENT_RULE',
          'CAN_UPDATE_ENGAGEMENT_RULE',
        ].map(id => ({ id })),
      },
    ],
  },
} as never;

const Session = ({ children }: { children: ReactNode }) => (
  <AuthContext.Provider value={session}>{children}</AuthContext.Provider>
);

const templates = {
  request: { query: BlockTemplateListDocument, variables: { take: 100 } },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: {
    data: {
      blockTemplates: {
        __typename: 'PaginatedBlockTemplate',
        nodes: ['Newsletter box', 'Crowdfunding box'].map((name, index) => ({
          __typename: 'BlockTemplate',
          id: `template-${index + 1}`,
          createdAt: '2026-01-01T00:00:00.000Z',
          modifiedAt: '2026-01-01T00:00:00.000Z',
          name,
          blocks: [],
        })),
        pageInfo: {
          __typename: 'PageInfo',
          startCursor: null,
          endCursor: null,
          hasNextPage: false,
          hasPreviousPage: false,
        },
        totalCount: 2,
      },
    },
  },
} as const;

const premium = memberPlanFixture('plan-premium', 'Premium');

type Options = {
  rules?: FullEngagementRuleFragment[];
  signupProblem?: NewsletterSignupProblem | null;
  noTemplates?: boolean;
};

let created: CreateEngagementRuleMutationVariables[] = [];
let updated: unknown[] = [];

beforeEach(() => {
  created = [];
  updated = [];
});

const mocks = ({
  rules = [],
  signupProblem = null,
  noTemplates = false,
}: Options): MockLink.MockedResponse[] => [
  {
    request: { query: EngagementRulesDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: { data: { engagementRules: rules } },
  },
  {
    request: { query: NewsletterSignupProblemDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: { data: { newsletterSignupProblem: signupProblem } },
  },
  noTemplates ?
    {
      ...templates,
      result: {
        data: {
          blockTemplates: {
            ...templates.result.data.blockTemplates,
            nodes: [],
            totalCount: 0,
          },
        },
      },
    }
  : templates,
  memberPlanListMock([premium]),
  pageListMock([]),
  {
    request: { query: EngagementRuleDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: ({ id }: { id: string }) => ({
      data: { engagementRule: { ...(rules[0] ?? ruleFixture()), id } },
    }),
  },
  {
    request: { query: CreateEngagementRuleDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: CreateEngagementRuleMutationVariables) => {
      created.push(JSON.parse(JSON.stringify(variables)));

      return {
        data: { createEngagementRule: ruleFixture({ id: 'rule-2' }) },
      };
    },
  },
  {
    request: { query: UpdateEngagementRuleDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: unknown) => {
      updated.push(JSON.parse(JSON.stringify(variables)));

      return { data: { updateEngagementRule: ruleFixture() } };
    },
  },
];

const render = (route: string, options: Options = {}) =>
  renderFormRoutes(
    {
      '/audience-engagement/create': <CreateEngagementRule />,
      '/audience-engagement/edit/:id': <EditEngagementRule />,
    },
    { route, mocks: mocks(options), wrapper: Session }
  );

const preset = (
  name: 'growNewsletter' | 'promoteMemberships' | 'displayAnnouncement',
  options?: Options
) => render(`/audience-engagement/create?preset=${name}`, options);

const stageAt = (index: number) => within(screen.getByTestId(`stage-${index}`));
const stageCount = () => screen.queryAllByTestId(/^stage-\d+$/).length;
const switchIn = (scope: Pick<typeof screen, 'queryByRole'>, label: string) =>
  scope.queryByRole('switch', { name: new RegExp(`^${label}`) });
const switchOf = (scope: Pick<typeof screen, 'getByRole'>, label: string) =>
  scope.getByRole('switch', { name: new RegExp(`^${label}`) });
const save = () => screen.getByTestId('saveButton');

describe('the engagement rule form', () => {
  it('is memoised by the React Compiler', () => {
    expect(EngagementRuleCreateForm.toString()).toMatch(/\$\[\d+\]/);
    expect(EngagementRuleEditForm.toString()).toMatch(/\$\[\d+\]/);
  });

  it('asks an announcement for one message, without meter or stages', () => {
    preset('displayAnnouncement');

    expect(stageCount()).toBe(1);
    expect(stageAt(0).getByText('engagement.form.message')).toBeInTheDocument();
    expect(
      queryLabel('engagement.form.meterWindowDays')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'engagement.form.addStage' })
    ).toBeNull();
  });

  it('asks a metered rule for the window and the stages', () => {
    preset('promoteMemberships');

    expect(queryLabel('engagement.form.meterWindowDays')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'engagement.form.addStage' })
    ).toBeInTheDocument();
    expect(stageAt(0).getByText('engagement.form.stage')).toBeInTheDocument();
  });

  it('only offers restricting the article on the last stage, after the article', () => {
    preset('growNewsletter');

    const last = stageCount() - 1;

    expect(switchIn(stageAt(0), 'engagement.form.hard')).toBeNull();
    expect(switchIn(stageAt(last), 'engagement.form.hard')).toBeChecked();
  });

  it('adds a stage before the stage that restricts the article, which stays last', async () => {
    const { user } = preset('growNewsletter');
    const before = stageCount();

    await user.click(
      screen.getByRole('button', { name: 'engagement.form.addStage' })
    );

    expect(stageCount()).toBe(before + 1);
    expect(switchIn(stageAt(before), 'engagement.form.hard')).toBeChecked();
    expect(switchIn(stageAt(before - 1), 'engagement.form.hard')).toBeNull();
  });

  it('makes a restricting stage soft once it no longer cuts the article', async () => {
    const { user } = preset('growNewsletter');
    const last = stageAt(stageCount() - 1);

    expect(
      last.getByRole('combobox', { name: /^engagement\.form\.requirement/ })
    ).toBeInTheDocument();

    await user.click(
      last.getByRole('combobox', { name: /^engagement\.form\.placement/ })
    );
    await user.click(
      screen.getByRole('option', { name: 'engagement.placement.MODAL' })
    );

    expect(
      last.queryByRole('combobox', { name: /^engagement\.form\.requirement/ })
    ).toBeNull();
    expect(switchIn(last, 'engagement.form.dismissible')).toBeChecked();
  });

  it('explains what a newsletter wall asks of readers', () => {
    preset('growNewsletter');

    expect(screen.getByTestId('newsletter-note')).toBeInTheDocument();
  });

  it('shows no newsletter note for other goals', () => {
    preset('promoteMemberships');

    expect(screen.queryByTestId('newsletter-note')).toBeNull();
  });

  it("warns when the rule asks for the email but sign-ups can't reach Mailchimp", async () => {
    preset('growNewsletter', {
      signupProblem: NewsletterSignupProblem.NoIntegration,
    });

    expect(
      await screen.findByTestId('newsletter-signup-problem')
    ).toBeInTheDocument();
  });

  it('turns a metered rule into one message when it becomes an announcement', async () => {
    const { user } = preset('promoteMemberships');

    await user.click(
      screen.getByRole('radio', { name: /^engagement\.goal\.ANNOUNCEMENT/ })
    );

    expect(stageCount()).toBe(1);
    expect(
      queryLabel('engagement.form.meterWindowDays')
    ).not.toBeInTheDocument();
  });

  it('excludes members while the goal is memberships', async () => {
    const { user } = preset('growNewsletter');
    const excluded = () =>
      within(
        formSectionOf('engagement.form.audience').getByRole('combobox', {
          name: /^engagement\.form\.audienceExcept/,
        }).parentElement as HTMLElement
      );

    expect(excluded().queryByText(/^Engagement\.audience\.MEMBERS/)).toBeNull();

    await user.click(
      screen.getByRole('radio', { name: /^engagement\.goal\.MEMBERSHIP/ })
    );

    expect(
      excluded().getByText(/^Engagement\.audience\.MEMBERS/)
    ).toBeInTheDocument();
  });

  it('shows a rule to one audience, excludes others and asks for the plans of members', async () => {
    const { user } = preset('displayAnnouncement');
    const audience = formSectionOf('engagement.form.audience');

    await user.click(
      audience.getByRole('radio', { name: /^Engagement\.audience\.MEMBERS/ })
    );

    expect(
      audience.getByLabelText(/^engagement\.form\.audienceMemberPlans/)
    ).toBeInTheDocument();

    await user.click(
      audience.getByRole('combobox', {
        name: /^engagement\.form\.audienceExcept/,
      })
    );

    expect(
      screen.queryByRole('option', { name: 'Engagement.audience.MEMBERS' })
    ).toBeNull();
    expect(
      screen.getByRole('option', { name: 'Engagement.audience.ANONYMOUS' })
    ).toBeInTheDocument();
  });

  it('asks for utm params once readers from a link are chosen', async () => {
    const { user } = preset('displayAnnouncement');
    const audience = formSectionOf('engagement.form.audience');

    expect(
      audience.queryByLabelText(/^engagement\.form\.audienceUtm/)
    ).toBeNull();

    await user.click(
      audience.getByRole('radio', { name: /^Engagement\.audience\.UTM/ })
    );

    expect(
      audience.getByLabelText(/^engagement\.form\.audienceUtm/)
    ).toBeInTheDocument();
  });

  it('shows a block template instead of the texts once switched on', async () => {
    const { user } = preset('displayAnnouncement');
    const message = stageAt(0);

    expect(
      message.getByRole('group', { name: 'engagement.form.description' })
    ).toBeInTheDocument();

    await waitFor(() =>
      expect(
        switchIn(message, 'engagement.form.useBlockTemplate')
      ).toBeEnabled()
    );
    await user.click(switchOf(message, 'engagement.form.useBlockTemplate'));

    expect(
      message.getByRole('combobox', { name: 'engagement.form.blockTemplate' })
    ).toHaveTextContent('Newsletter box');
    expect(
      message.queryByRole('group', { name: 'engagement.form.description' })
    ).toBeNull();
    expect(
      message.getByRole('link', { name: 'blocks.blockTemplate.editTemplate' })
    ).toHaveAttribute('href', '/block-content/templates/edit/template-1');
    expect(
      message.getByRole('link', { name: 'engagement.form.newBlockTemplate' })
    ).toHaveAttribute('target', '_blank');
  });

  it('can not switch to a block template while there is none', async () => {
    preset('displayAnnouncement', { noTemplates: true });

    await waitFor(() =>
      expect(
        screen.getByText('engagement.form.noBlockTemplates')
      ).toBeInTheDocument()
    );
    expect(
      switchIn(stageAt(0), 'engagement.form.useBlockTemplate')
    ).toBeDisabled();
  });

  it('warns about a pop-up readers can not leave, but keeps it', async () => {
    const { user } = preset('displayAnnouncement');
    const message = stageAt(0);

    await user.click(
      message.getByRole('combobox', { name: /^engagement\.form\.placement/ })
    );
    await user.click(
      screen.getByRole('option', { name: 'engagement.placement.MODAL' })
    );
    await user.click(switchOf(message, 'engagement.form.dismissible'));

    for (const remove of message.queryAllByRole('button', {
      name: /^form\.array\.remove/,
    })) {
      await user.click(remove);
    }

    expect(message.getByText('engagement.form.noWayOut')).toBeInTheDocument();
  });

  it('lets a banner that can be closed shrink instead of disappearing', async () => {
    const { user } = preset('displayAnnouncement');
    const message = stageAt(0);

    expect(switchIn(message, 'engagement.form.collapsible')).not.toBeNull();

    await user.click(switchOf(message, 'engagement.form.dismissible'));

    expect(switchIn(message, 'engagement.form.collapsible')).toBeNull();
  });

  it('keeps rarely needed stage options behind more options', async () => {
    const { user } = preset('displayAnnouncement');
    const message = stageAt(0);

    expect(
      message.queryByLabelText(/^engagement\.form\.cta/, { selector: 'input' })
    ).toBeNull();

    await user.click(
      message.getByRole('button', { name: 'engagement.form.moreOptions' })
    );

    expect(
      message.getByLabelText(/^engagement\.form\.cta/, { selector: 'input' })
    ).toBeInTheDocument();
    expect(
      message.getByLabelText(/^engagement\.form\.embedUrl/, {
        selector: 'input',
      })
    ).toBeInTheDocument();
  });

  it('shows the options a stage already uses', async () => {
    render('/audience-engagement/edit/rule-1', {
      rules: [ruleFixture({ stages: [stage({ cta: 'Read on' })] })],
    });

    expect(await screen.findByDisplayValue('Read on')).toBeInTheDocument();
  });

  it('collapses and expands each stage on its own', async () => {
    const { user } = preset('growNewsletter');
    const toggle = stageAt(0).getAllByRole('button', { expanded: true })[0];

    await user.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(
      stageAt(1).getAllByRole('button', { expanded: true })[0]
    ).toBeInTheDocument();
  });

  it('sums up the rule, and each stage in its header', () => {
    preset('promoteMemberships');

    expect(screen.getByTestId('rule-summary').children.length).toBe(
      stageCount()
    );
    expect(stageAt(0).getByText(/^engagement\.summary\./)).toBeInTheDocument();
  });

  it('points out stages out of order while editing, before saving', async () => {
    const { user } = preset('growNewsletter');
    const second = stageAt(1).getByLabelText(
      /^engagement\.form\.afterArticles/,
      {
        selector: 'input',
      }
    );

    await user.clear(second);
    await user.type(second, '0');

    expect(
      stageAt(1).getByText('engagement.validation.ascending')
    ).toBeInTheDocument();
  });

  it('hides showing first while no other rule competes', async () => {
    preset('displayAnnouncement');

    await waitFor(() => expect(screen.queryByTestId('conflicts')).toBeNull());
    expect(switchIn(screen, 'engagement.form.showFirst')).toBeNull();
  });

  it('shows the competing rules and offers to show this one first', async () => {
    preset('displayAnnouncement', { rules: [ruleFixture()] });

    expect(await screen.findByTestId('conflicts')).toHaveTextContent(
      'engagement.conflict.competes'
    );
    expect(switchIn(screen, 'engagement.form.showFirst')).not.toBeChecked();
  });

  it('keeps a rule without a name from being saved', async () => {
    const { user } = preset('displayAnnouncement');

    await user.click(save());

    await waitFor(() =>
      expect(getFieldByLabel('engagement.form.name*')).toHaveAttribute(
        'aria-invalid',
        'true'
      )
    );
    expect(created).toHaveLength(0);
  });
});

describe('creating an engagement rule', () => {
  it('starts with the presets and leads back to the rules', () => {
    render('/audience-engagement/create');

    expect(
      screen.getByText('engagement.preset.growNewsletter')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'back' })).toHaveAttribute(
      'href',
      '/audience-engagement'
    );
  });

  it('ignores a preset it does not know', () => {
    render('/audience-engagement/create?preset=toString');

    expect(
      screen.getByText('engagement.preset.growNewsletter')
    ).toBeInTheDocument();
  });

  it('opens a copy of a rule, inactive and unsaved', async () => {
    render('/audience-engagement/create?copyOf=rule-1');

    expect(
      await screen.findByDisplayValue('engagement.copyName')
    ).toBeInTheDocument();
    expect(switchIn(screen, 'engagement.form.active')).not.toBeChecked();
    expect(screen.getByDisplayValue('Help us')).toBeInTheDocument();
  });

  const fillAnnouncement = async () => {
    const result = preset('displayAnnouncement', { rules: [ruleFixture()] });

    await result.user.type(getFieldByLabel('engagement.form.name*'), 'Launch');
    await result.user.type(
      stageAt(0).getByLabelText(/^engagement\.form\.title/),
      'Help us'
    );
    await result.user.click(save());

    return result;
  };

  it('sums up a new rule visually and warns about competing rules before it is saved', async () => {
    await fillAnnouncement();

    const review = await screen.findByTestId('rule-review');

    expect(review).toHaveTextContent('Launch');
    expect(review).toHaveTextContent('Help us');
    expect(
      review.querySelector('[data-testid="preset-illustration"]')
    ).toHaveAttribute('data-placement', 'BANNER');
    await waitFor(() =>
      expect(review).toHaveTextContent('engagement.conflict.competes')
    );
    expect(created).toHaveLength(0);
  });

  it('saves once the summary was confirmed, and opens the new rule', async () => {
    const { user, currentPath } = await fillAnnouncement();

    await user.click(await screen.findByTestId('confirmSaveButton'));

    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0].input).toMatchObject({
      name: 'Launch',
      goal: EngagementGoal.Announcement,
      audiences: [],
      priority: 0,
      stages: [{ title: 'Help us', enforcement: EngagementEnforcement.Soft }],
    });
    await waitFor(() =>
      expect(currentPath()).toBe('/audience-engagement/edit/rule-2')
    );
  });

  it('goes back to editing without saving', async () => {
    const { user } = await fillAnnouncement();

    await user.click(await screen.findByRole('button', { name: 'cancel' }));

    await waitFor(() => expect(screen.queryByTestId('rule-review')).toBeNull());
    expect(getFieldByLabel('engagement.form.name*')).toHaveValue('Launch');
    expect(created).toHaveLength(0);
  });
});

describe('editing an engagement rule', () => {
  it('saves the rule with its audiences and the switch to show it first', async () => {
    const { user } = render('/audience-engagement/edit/rule-1', {
      rules: [
        ruleFixture({
          audiences: [EngagementAudience.Members],
          priority: 10,
        }),
        ruleFixture({ id: 'rule-3', name: 'Other' }),
      ],
    });

    await waitFor(() =>
      expect(getFieldByLabel('engagement.form.name*')).toHaveValue(
        'Crowdfunding'
      )
    );
    await user.click(save());

    await waitFor(() => expect(updated).toHaveLength(1));
    expect(updated[0]).toMatchObject({
      input: {
        id: 'rule-1',
        audiences: [EngagementAudience.Members],
        priority: 10,
        stages: [
          {
            title: 'Help us',
            actions: [{ label: 'Give', url: 'https://example.com' }],
          },
        ],
      },
    });
  });

  it('leads back to the rules for a rule that does not exist (any more)', async () => {
    const { currentPath } = renderFormRoutes(
      {
        '/audience-engagement': <p>rule list</p>,
        '/audience-engagement/edit/:id': <EditEngagementRule />,
      },
      {
        route: '/audience-engagement/edit/gone',
        wrapper: Session,
        mocks: [
          {
            request: {
              query: EngagementRuleDocument,
              variables: { id: 'gone' },
            },
            result: {
              errors: [{ message: 'Engagement rule gone not found.' }],
            },
          },
        ],
      }
    );

    expect(await screen.findByText('rule list')).toBeInTheDocument();
    expect(currentPath()).toBe('/audience-engagement');
  });

  it('shows what the rule does on request', async () => {
    const { user } = render('/audience-engagement/edit/rule-1');

    await user.click(
      await screen.findByRole('button', { name: 'engagement.view.overview' })
    );

    expect(await screen.findByTestId('rule-review')).toHaveTextContent(
      'Crowdfunding'
    );
  });
});

function queryLabel(label: string) {
  return screen.queryByLabelText(
    new RegExp(`^${label.replace(/\./g, '\\.')}`),
    { selector: 'input, textarea' }
  );
}
