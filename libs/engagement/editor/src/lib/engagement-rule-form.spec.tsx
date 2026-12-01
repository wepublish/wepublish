import { MockedResponse } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { zodResolver } from '@hookform/resolvers/zod';
import { createTheme, ThemeProvider } from '@mui/material';
import '@testing-library/jest-dom/vitest';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { TFunction } from 'i18next';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { MemoryRouter } from 'react-router-dom';
import {
  EngagementActionRole,
  EngagementActionType,
  EngagementAudience,
  EngagementEnforcement,
  EngagementGoal,
  EngagementPlacement,
  EngagementRequirement,
  BlockTemplateListDocument,
  EngagementRulesDocument,
  FullEngagementRuleFragment,
  NewsletterSignupProblem,
  NewsletterSignupProblemDocument,
} from '@wepublish/editor/api';
import { EngagementRuleForm } from './engagement-rule-form';
import {
  EngagementRuleValues,
  actionDefaults,
  SHOW_FIRST_PRIORITY,
  createEngagementRuleSchema,
  engagementRuleProblems,
} from './engagement-rule-values';
import { ENGAGEMENT_PRESETS } from './presets';

const t = ((key: string) => key) as unknown as TFunction;

const competing: FullEngagementRuleFragment = {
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
  stages: [
    {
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
      actions: [
        {
          __typename: 'EngagementAction',
          id: 'action-1',
          type: EngagementActionType.Url,
          label: 'Give',
          url: 'https://example.com',
          style: '',
          role: EngagementActionRole.Primary,
        },
      ],
    },
  ],
};

const Values = () => {
  const values = useWatch<EngagementRuleValues>();

  return <pre data-testid="values">{JSON.stringify(values)}</pre>;
};

const Harness = ({
  values,
  onSubmit = () => undefined,
}: {
  values: EngagementRuleValues;
  onSubmit?: (values: EngagementRuleValues) => void;
}) => {
  const form = useForm<EngagementRuleValues>({
    defaultValues: values,
    resolver: zodResolver(createEngagementRuleSchema(t)),
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <EngagementRuleForm />
        <Values />
        <button type="submit">submit</button>
      </form>
    </FormProvider>
  );
};

const blockTemplatesMock = {
  request: { query: BlockTemplateListDocument, variables: { take: 100 } },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: {
    data: {
      blockTemplates: {
        __typename: 'PaginatedBlockTemplate',
        nodes: [
          {
            __typename: 'BlockTemplate',
            id: 'template-1',
            createdAt: '2026-01-01T00:00:00.000Z',
            modifiedAt: '2026-01-01T00:00:00.000Z',
            name: 'Newsletter box',
            blocks: [],
          },
          {
            __typename: 'BlockTemplate',
            id: 'template-2',
            createdAt: '2026-01-01T00:00:00.000Z',
            modifiedAt: '2026-01-01T00:00:00.000Z',
            name: 'Crowdfunding box',
            blocks: [],
          },
        ],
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
};

const signupProblemMock = (
  newsletterSignupProblem: NewsletterSignupProblem | null
) => ({
  request: { query: NewsletterSignupProblemDocument },
  result: { data: { newsletterSignupProblem } },
});

const rulesMock = (rules: FullEngagementRuleFragment[]) => ({
  request: { query: EngagementRulesDocument },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: { data: { engagementRules: rules } },
});

const renderForm = (
  values: EngagementRuleValues,
  onSubmit?: (values: EngagementRuleValues) => void,
  mocks: MockedResponse[] = []
) =>
  render(
    <ThemeProvider theme={createTheme({ cssVariables: true })}>
      <MockedProvider mocks={mocks}>
        <MemoryRouter>
          <Harness
            values={values}
            onSubmit={onSubmit}
          />
        </MemoryRouter>
      </MockedProvider>
    </ThemeProvider>
  );

const values = (): EngagementRuleValues =>
  JSON.parse(screen.getByTestId('values').textContent ?? '{}');

describe('EngagementRuleForm', () => {
  it('asks an announcement for one message, without meter or stages', () => {
    renderForm(ENGAGEMENT_PRESETS.displayAnnouncement());

    expect(screen.getAllByTestId(/^stage-/)).toHaveLength(1);
    expect(screen.queryByLabelText(/engagement.form.afterArticles/)).toBeNull();
    expect(
      screen.queryByLabelText(/engagement.form.meterWindowDays/)
    ).toBeNull();
    expect(screen.queryByText('engagement.form.addStage')).toBeNull();
    expect(screen.queryByText('engagement.form.hard')).toBeNull();
  });

  it('asks a metered rule for the window and the stages', () => {
    renderForm(ENGAGEMENT_PRESETS.growNewsletter());

    expect(screen.getAllByTestId(/^stage-/)).toHaveLength(2);
    expect(
      screen.getAllByLabelText(/engagement.form.meterWindowDays/).length
    ).toBeGreaterThan(0);
    expect(screen.queryByText(/newsletterReferral/)).toBeNull();
    expect(screen.getByText('engagement.form.addStage')).toBeInTheDocument();
  });

  it('only offers restricting the article on the last stage, after the article', () => {
    renderForm(ENGAGEMENT_PRESETS.growNewsletter());

    const [first, last] = screen.getAllByTestId(/^stage-/);

    expect(first).not.toHaveTextContent('engagement.form.hard');
    expect(first).not.toHaveTextContent('engagement.form.requirement');
    expect(last).toHaveTextContent('engagement.form.hard');
    expect(last).toHaveTextContent('engagement.form.requirement');
    expect(last).toHaveTextContent('engagement.form.previewBlocks');
  });

  it('restricts the article again once switched back on', () => {
    renderForm(ENGAGEMENT_PRESETS.growNewsletter());

    const last = () => screen.getByTestId('stage-1');
    const restrict = () =>
      within(last()).getByRole('switch', { name: /engagement.form.hard/ });

    fireEvent.click(restrict());

    expect(restrict()).not.toBeChecked();
    expect(last()).not.toHaveTextContent('engagement.form.requirement');

    fireEvent.click(restrict());

    expect(restrict()).toBeChecked();
    expect(last()).toHaveTextContent('engagement.form.requirement');
  });

  it('adds a stage before the stage that restricts the article, which stays last', () => {
    renderForm(ENGAGEMENT_PRESETS.growNewsletter());

    fireEvent.click(screen.getByText('engagement.form.addStage'));

    const stages = values().stages;

    expect(stages).toHaveLength(3);
    expect(stages.map(({ enforcement }) => enforcement)).toEqual([
      EngagementEnforcement.Soft,
      EngagementEnforcement.Soft,
      EngagementEnforcement.Hard,
    ]);
    expect(stages[1].afterArticles).toBeGreaterThan(stages[0].afterArticles);
  });

  it('makes a restricting stage soft once it no longer cuts the article', async () => {
    renderForm(ENGAGEMENT_PRESETS.growNewsletter());
    const [, last] = screen.getAllByTestId(/^stage-/);

    fireEvent.mouseDown(
      within(last).getByRole('combobox', { name: /engagement.form.placement/ })
    );
    fireEvent.click(
      await screen.findByRole('option', {
        name: `engagement.placement.${EngagementPlacement.Inline}`,
      })
    );

    expect(values().stages[1]).toMatchObject({
      placement: EngagementPlacement.Inline,
      enforcement: EngagementEnforcement.Soft,
      requirement: null,
    });
  });

  it('explains what a newsletter wall asks of readers', () => {
    renderForm(ENGAGEMENT_PRESETS.growNewsletter());

    expect(screen.getByTestId('newsletter-note')).toHaveTextContent(
      'engagement.form.newsletterNote'
    );
  });

  it("warns when the rule asks for the email but sign-ups can't reach Mailchimp", async () => {
    renderForm(ENGAGEMENT_PRESETS.growNewsletter(), undefined, [
      signupProblemMock('disabled'),
    ]);

    expect(
      await screen.findByTestId('newsletter-signup-problem')
    ).toHaveTextContent('engagement.form.newsletterProblem.disabled');
    expect(
      screen.getByRole('link', {
        name: 'engagement.form.newsletterProblemLink',
      })
    ).toHaveAttribute('href', '/integrations/mailchimp-sync');
  });

  it('warns about nothing while sign-ups work', async () => {
    renderForm(ENGAGEMENT_PRESETS.growNewsletter(), undefined, [
      signupProblemMock(null),
    ]);

    await new Promise(resolve => setTimeout(resolve, 20));
    expect(screen.queryByTestId('newsletter-signup-problem')).toBeNull();
  });

  it('shows no newsletter note for other goals', () => {
    renderForm(ENGAGEMENT_PRESETS.promoteMemberships());

    expect(screen.queryByTestId('newsletter-note')).toBeNull();
  });

  it('turns a metered rule into one message when it becomes an announcement', () => {
    renderForm(ENGAGEMENT_PRESETS.growNewsletter());

    fireEvent.click(screen.getByDisplayValue('ANNOUNCEMENT'));

    expect(values()).toMatchObject({
      goal: 'ANNOUNCEMENT',
      meterWindowDays: null,
      stages: [{ afterArticles: 0, enforcement: 'SOFT', requirement: null }],
    });
    expect(screen.getAllByTestId(/^stage-/)).toHaveLength(1);
  });

  it('refuses inconsistent stages', async () => {
    const onSubmit = vi.fn();
    const preset = ENGAGEMENT_PRESETS.growNewsletter();

    renderForm(
      {
        ...preset,
        name: 'Grow',
        stages: preset.stages.map(stage => ({
          ...stage,
          afterArticles: 2,
          actions: stage.actions.map(action => ({
            ...action,
            url: action.url || 'https://example.com',
          })),
        })),
      },
      onSubmit
    );

    fireEvent.click(screen.getByText('submit'));

    expect(
      (await screen.findAllByText('engagement.validation.ascending')).length
    ).toBeGreaterThan(0);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('points out stages out of order while editing, before saving', () => {
    renderForm(ENGAGEMENT_PRESETS.growNewsletter());

    expect(screen.queryByText('engagement.validation.ascending')).toBeNull();

    const [, last] = screen.getAllByTestId(/^stage-/);

    fireEvent.change(
      last.querySelector(
        'input[name="stages.1.afterArticles"]'
      ) as HTMLInputElement,
      { target: { value: '1' } }
    );

    expect(last).toHaveTextContent('engagement.validation.ascending');
    expect(
      screen.getAllByRole('button', { name: /engagement.form.stage/ })[1]
    ).toHaveTextContent('engagement.validation.ascending');
  });

  it('lists what keeps the rule from being saved, by stage', async () => {
    const preset = ENGAGEMENT_PRESETS.growNewsletter();

    renderForm({
      ...preset,
      name: '',
      stages: preset.stages.map(stage => ({ ...stage, afterArticles: 2 })),
    });

    expect(screen.queryByTestId('rule-problems')).toBeNull();

    fireEvent.click(screen.getByText('submit'));

    const problems = await screen.findByTestId('rule-problems');

    expect(problems).toHaveTextContent('engagement.form.name');
    expect(problems).toHaveTextContent('engagement.form.stage');
    expect(problems).toHaveTextContent('engagement.validation.ascending');
  });

  it('shows a block template instead of the texts once switched on', async () => {
    renderForm(ENGAGEMENT_PRESETS.promoteMemberships(), undefined, [
      blockTemplatesMock,
    ]);
    const [stage] = screen.getAllByTestId(/^stage-/);
    const useTemplate = await within(stage).findByRole('switch', {
      name: /engagement.form.useBlockTemplate/,
    });

    await waitFor(() => expect(useTemplate).toBeEnabled());
    expect(
      within(stage).queryByRole('combobox', {
        name: /engagement.form.blockTemplate/,
      })
    ).toBeNull();
    expect(stage).toHaveTextContent('engagement.form.description');

    fireEvent.click(useTemplate);

    expect(values().stages[0].blockTemplateId).toBe('template-1');
    expect(stage).not.toHaveTextContent('engagement.form.description');
    expect(stage).toHaveTextContent('engagement.form.title');

    fireEvent.mouseDown(
      within(stage).getByRole('combobox', {
        name: /engagement.form.blockTemplate/,
      })
    );

    expect(
      screen.getAllByRole('option').map(option => option.textContent)
    ).toEqual(['Newsletter box', 'Crowdfunding box']);

    fireEvent.click(screen.getByRole('option', { name: 'Crowdfunding box' }));

    expect(values().stages[0].blockTemplateId).toBe('template-2');

    fireEvent.click(useTemplate);

    expect(values().stages[0].blockTemplateId).toBeNull();
    expect(stage).toHaveTextContent('engagement.form.description');
  });

  it('opens the chosen block template, or a new one, in the template editor', async () => {
    renderForm(ENGAGEMENT_PRESETS.promoteMemberships(), undefined, [
      blockTemplatesMock,
    ]);
    const [stage] = screen.getAllByTestId(/^stage-/);
    const newTemplate = within(stage).getByRole('link', {
      name: 'engagement.form.newBlockTemplate',
    });

    expect(newTemplate).toHaveAttribute(
      'href',
      '/block-content/templates/create'
    );
    expect(newTemplate).toHaveAttribute('target', '_blank');
    expect(
      within(stage).queryByRole('link', {
        name: 'blocks.blockTemplate.editTemplate',
      })
    ).toBeNull();

    const useTemplate = within(stage).getByRole('switch', {
      name: /engagement.form.useBlockTemplate/,
    });

    await waitFor(() => expect(useTemplate).toBeEnabled());
    fireEvent.click(useTemplate);

    const edit = within(stage).getByRole('link', {
      name: 'blocks.blockTemplate.editTemplate',
    });

    expect(edit).toHaveAttribute(
      'href',
      '/block-content/templates/edit/template-1'
    );
    expect(edit).toHaveAttribute('target', '_blank');
  });

  it('can not switch to a block template while there is none', () => {
    renderForm(ENGAGEMENT_PRESETS.promoteMemberships());
    const [stage] = screen.getAllByTestId(/^stage-/);

    expect(
      within(stage).getByRole('switch', {
        name: /engagement.form.useBlockTemplate/,
      })
    ).toBeDisabled();
  });

  it('offers a block template in a banner too', async () => {
    renderForm(ENGAGEMENT_PRESETS.displayAnnouncement(), undefined, [
      blockTemplatesMock,
    ]);
    const [stage] = screen.getAllByTestId(/^stage-/);
    const useTemplate = within(stage).getByRole('switch', {
      name: /engagement.form.useBlockTemplate/,
    });

    await waitFor(() => expect(useTemplate).toBeEnabled());
    fireEvent.click(useTemplate);

    expect(values().stages[0].blockTemplateId).toBe('template-1');
    expect(stage).not.toHaveTextContent('engagement.form.text');
    expect(stage).toHaveTextContent('engagement.form.title');
  });

  it('warns about a pop-up readers can not leave, but keeps it', () => {
    const rule = ENGAGEMENT_PRESETS.promoteMemberships();
    const trap = {
      ...rule,
      stages: [
        {
          ...rule.stages[0],
          placement: EngagementPlacement.Modal,
          dismissible: false,
          collapsible: false,
          actions: [],
        },
      ],
    };
    const { unmount } = renderForm(trap);

    expect(screen.getByText('engagement.form.noWayOut')).toBeInTheDocument();
    expect(engagementRuleProblems(trap)).toEqual([]);
    unmount();

    renderForm({ ...trap, stages: [{ ...trap.stages[0], dismissible: true }] });

    expect(screen.queryByText('engagement.form.noWayOut')).toBeNull();
  });

  it('lets a banner that can be closed shrink instead of disappearing', () => {
    renderForm(ENGAGEMENT_PRESETS.displayAnnouncement());

    const collapsible = screen.getByRole('switch', {
      name: /engagement.form.collapsible/,
    });

    fireEvent.click(collapsible);

    expect(values().stages[0].collapsible).toBe(true);

    fireEvent.click(
      screen.getByRole('switch', { name: /engagement.form.dismissible/ })
    );

    expect(
      screen.queryByRole('switch', { name: /engagement.form.collapsible/ })
    ).toBeNull();
  });

  it('keeps rarely needed stage options behind more options', () => {
    renderForm(ENGAGEMENT_PRESETS.promoteMemberships());

    const [stage] = screen.getAllByTestId(/^stage-/);

    expect(stage).toHaveTextContent('engagement.form.title');
    expect(stage).not.toHaveTextContent('engagement.form.delaySeconds');
    expect(stage).not.toHaveTextContent('engagement.form.cta');

    fireEvent.click(
      within(stage).getByRole('button', { name: /engagement.form.moreOptions/ })
    );

    expect(stage).toHaveTextContent('engagement.form.delaySeconds');
    expect(stage).toHaveTextContent('engagement.form.cta');
  });

  it('offers html for every placement, the embed only for banners', () => {
    renderForm(ENGAGEMENT_PRESETS.promoteMemberships());

    const [stage] = screen.getAllByTestId(/^stage-/);

    fireEvent.click(
      within(stage).getByRole('button', { name: /engagement.form.moreOptions/ })
    );

    expect(stage).toHaveTextContent('engagement.form.html');
    expect(stage).not.toHaveTextContent('engagement.form.embedUrl');
  });

  it('shows the options a stage already uses', () => {
    const preset = ENGAGEMENT_PRESETS.promoteMemberships();

    renderForm({
      ...preset,
      stages: [{ ...preset.stages[0], delaySeconds: 5 }],
    });

    expect(screen.getAllByTestId(/^stage-/)[0]).toHaveTextContent(
      'engagement.form.delaySeconds'
    );
  });

  it('keeps peered articles behind more options', () => {
    renderForm(ENGAGEMENT_PRESETS.promoteMemberships());

    const settings = screen.getByTestId('rule-settings');

    expect(settings).toHaveTextContent('engagement.form.meterWindowDays');
    expect(settings).not.toHaveTextContent(
      'engagement.form.includePeeredArticles'
    );

    fireEvent.click(
      within(settings).getByRole('button', {
        name: /engagement.form.moreOptions/,
      })
    );

    expect(settings).toHaveTextContent('engagement.form.includePeeredArticles');
  });

  it('opens more options that hide an error on submit', async () => {
    const preset = ENGAGEMENT_PRESETS.promoteMemberships();

    renderForm({
      ...preset,
      name: 'Members',
      stages: [{ ...preset.stages[0], delaySeconds: -1 }],
    });

    const [stage] = screen.getAllByTestId(/^stage-/);
    const moreOptions = within(stage).getByRole('button', {
      name: /engagement.form.moreOptions/,
    });

    fireEvent.click(moreOptions);
    expect(stage).not.toHaveTextContent('engagement.form.delaySeconds');

    fireEvent.click(screen.getByText('submit'));

    await waitFor(() =>
      expect(stage).toHaveTextContent('engagement.form.delaySeconds')
    );
  });

  it('does not mark number fields as hidden', () => {
    const { container } = renderForm(ENGAGEMENT_PRESETS.growNewsletter());

    expect(container.querySelectorAll('[hidden]')).toHaveLength(0);
  });

  it('asks for the email alone at the end of the newsletter preset', () => {
    const [, wall] = ENGAGEMENT_PRESETS.growNewsletter().stages;

    expect(wall.requirement).toBe(EngagementRequirement.Newsletter);
    expect(wall.actions).toEqual([]);
  });

  it('lays out each action as its own group', () => {
    const preset = ENGAGEMENT_PRESETS.promoteMemberships();

    renderForm({
      ...preset,
      stages: [
        {
          ...preset.stages[0],
          actions: [
            actionDefaults({ type: EngagementActionType.Membership }),
            actionDefaults({ type: EngagementActionType.Register }),
            actionDefaults({ type: EngagementActionType.Login }),
          ],
        },
        ...preset.stages.slice(1),
      ],
    });

    const [first] = screen.getAllByTestId(/^stage-/);

    expect(first.querySelectorAll('[data-testid="action"]')).toHaveLength(3);
  });

  it('keeps the rule settings in one column, independent of the stages', () => {
    renderForm(ENGAGEMENT_PRESETS.growNewsletter());

    const settings = screen.getByTestId('rule-settings');

    expect(settings).toHaveTextContent('engagement.form.goal');
    expect(settings).toHaveTextContent('engagement.form.audience');
    expect(settings).toHaveTextContent('engagement.form.trigger');
    expect(settings).not.toContainElement(screen.getAllByTestId(/^stage-/)[0]);
  });

  it('spaces the stages with a gap, which open stages can not collapse', () => {
    renderForm(ENGAGEMENT_PRESETS.growNewsletter());

    // An open accordion drops its top margin when it is the first of its
    // type, so margins put the first stage right under the heading.
    const column = screen.getByTestId('stages');

    expect(getComputedStyle(column).gap).not.toBe('');
    expect(getComputedStyle(column).gap).not.toBe('0');
  });

  it('collapses and expands each stage on its own', () => {
    renderForm(ENGAGEMENT_PRESETS.growNewsletter());

    const [first, last] = screen.getAllByRole('button', {
      name: /engagement.form.stage/,
    });

    expect(first).toHaveAttribute('aria-expanded', 'true');
    expect(last).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(first);

    expect(first).toHaveAttribute('aria-expanded', 'false');
    expect(last).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(first);

    expect(first).toHaveAttribute('aria-expanded', 'true');
  });

  it('sums up each stage in its header, to tell collapsed stages apart', () => {
    renderForm(ENGAGEMENT_PRESETS.growNewsletter());

    const [first] = screen.getAllByRole('button', {
      name: /engagement.form.stage/,
    });

    expect(first).toHaveTextContent('engagement.summary.articles');
  });

  it('sums up the rule one stage per line', () => {
    renderForm(ENGAGEMENT_PRESETS.growNewsletter());

    expect(
      screen.getByTestId('rule-summary').querySelectorAll('li')
    ).toHaveLength(2);
  });

  it('opens collapsed stages that have errors on submit', async () => {
    const preset = ENGAGEMENT_PRESETS.promoteMemberships();

    renderForm({
      ...preset,
      name: 'Members',
      stages: [...preset.stages, { ...preset.stages[0], afterArticles: 1 }],
    });

    const [, last] = screen.getAllByRole('button', {
      name: /engagement.form.stage/,
    });

    fireEvent.click(last);
    expect(last).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(screen.getByText('submit'));

    await waitFor(() => expect(last).toHaveAttribute('aria-expanded', 'true'));
  });

  it('hides the priority while no other rule competes', async () => {
    renderForm(ENGAGEMENT_PRESETS.displayAnnouncement(), undefined, [
      rulesMock([]),
    ]);

    await waitFor(() =>
      expect(screen.queryByTestId('conflicts')).not.toBeInTheDocument()
    );
    expect(screen.queryByLabelText('engagement.form.showFirst')).toBeNull();
  });

  it('shows the competing rules and offers to show this one first', async () => {
    renderForm(ENGAGEMENT_PRESETS.displayAnnouncement(), undefined, [
      rulesMock([competing]),
    ]);

    expect(await screen.findByTestId('conflicts')).toHaveTextContent(
      'engagement.conflict.competes'
    );

    fireEvent.click(screen.getByLabelText('engagement.form.showFirst'));
    expect(values().priority).toBe(SHOW_FIRST_PRIORITY);

    fireEvent.click(screen.getByLabelText('engagement.form.showFirst'));
    expect(values().priority).toBe(0);
  });

  it('only informs about a conflict the other rule already settles', async () => {
    renderForm(ENGAGEMENT_PRESETS.displayAnnouncement(), undefined, [
      rulesMock([{ ...competing, priority: SHOW_FIRST_PRIORITY }]),
    ]);

    expect(await screen.findByTestId('conflicts-settled')).toHaveTextContent(
      'engagement.conflict.otherFirst'
    );
    expect(screen.queryByTestId('conflicts')).toBeNull();
    expect(screen.queryByLabelText('engagement.form.showFirst')).toBeNull();
  });

  it('keeps the override of a rule that is shown first', () => {
    renderForm({
      ...ENGAGEMENT_PRESETS.displayAnnouncement(),
      priority: SHOW_FIRST_PRIORITY,
    });

    expect(screen.getByLabelText('engagement.form.showFirst')).toBeChecked();
  });

  it('shows a rule to one audience and excludes others', async () => {
    renderForm(ENGAGEMENT_PRESETS.growNewsletter());

    expect(values().audiences).toEqual([EngagementAudience.Anonymous]);
    expect(
      screen.queryByLabelText('engagement.form.audienceMemberPlans')
    ).toBeNull();
    expect(screen.queryByPlaceholderText('utm_medium=email')).toBeNull();

    fireEvent.click(screen.getByDisplayValue(EngagementAudience.Members));

    const exclude = screen.getByRole('combobox', {
      name: 'engagement.form.audienceExcept',
    });

    fireEvent.mouseDown(exclude);

    expect(
      await screen.findByRole('option', {
        name: /^Engagement.audience.MEMBERS/,
      })
    ).toHaveAttribute('aria-disabled', 'true');

    fireEvent.click(
      screen.getByRole('option', { name: /^Engagement.audience.UTM/ })
    );

    expect(values().audiences).toEqual([EngagementAudience.Members]);
    expect(values().excludedAudiences).toEqual([EngagementAudience.Utm]);
    expect(
      screen.getByLabelText('engagement.form.audienceMemberPlans')
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText('utm_medium=email')).toBeInTheDocument();
    expect(screen.getByDisplayValue(EngagementAudience.Utm)).toBeDisabled();

    fireEvent.click(screen.getByLabelText('Engagement.audience.everyone'));

    expect(values().audiences).toEqual([]);
  });

  it('excludes members while the goal is memberships', () => {
    renderForm(ENGAGEMENT_PRESETS.growNewsletter());

    expect(
      screen.getByText('engagement.form.audienceNewsletterImplied')
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('radio', { name: /^engagement\.goal\.MEMBERSHIP\b/ })
    );

    expect(values().excludedAudiences).toEqual([EngagementAudience.Members]);
    expect(
      screen.queryByText('engagement.form.audienceNewsletterImplied')
    ).toBeNull();

    fireEvent.click(
      screen.getByRole('radio', { name: /^engagement\.goal\.NEWSLETTER\b/ })
    );

    expect(values().excludedAudiences).toEqual([]);
  });

  it('saves a consistent rule', async () => {
    const onSubmit = vi.fn();
    const preset = ENGAGEMENT_PRESETS.promoteMemberships();

    renderForm({ ...preset, name: 'Members' }, onSubmit);

    fireEvent.click(screen.getByText('submit'));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  });
});
