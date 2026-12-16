import { formLeafPaths } from '@wepublish/form/core';
import {
  EngagementActionRole,
  EngagementActionType,
  EngagementAudience,
  EngagementEnforcement,
  EngagementGoal,
  EngagementPlacement,
  EngagementRequirement,
} from '@wepublish/editor/api';
import {
  engagementRuleSchema,
  fromRuleValues,
  toRuleValues,
} from './engagement-rule.schema';
import {
  EngagementRuleValues,
  actionDefaults,
  hardStage,
  stageDefaults,
} from './engagement-rule-values';
import { ENGAGEMENT_PRESETS } from './presets';

const rule = (
  values: Partial<EngagementRuleValues> = {}
): EngagementRuleValues => ({
  ...ENGAGEMENT_PRESETS.promoteMemberships(),
  name: 'Memberships',
  ...values,
});

const issuesOf = (values: EngagementRuleValues) => {
  const result = engagementRuleSchema.safeParse(fromRuleValues(values));

  return result.success ?
      []
    : result.error.issues.map(issue => ({
        path: issue.path.join('.'),
        message: issue.message,
        ...('params' in issue && issue.params ? { params: issue.params } : {}),
      }));
};

describe('engagementRuleSchema', () => {
  it('edits a stage that restricts the article as a switch, and gives it back as its enforcement', () => {
    const values = rule({
      stages: [
        stageDefaults({ afterArticles: 0 }),
        hardStage({ afterArticles: 3 }),
      ],
    });
    const form = fromRuleValues(values);

    expect(form.stages?.map(stage => stage?.hard)).toEqual([false, true]);
    expect(
      toRuleValues(engagementRuleSchema.parse(form)).stages.map(
        stage => stage.enforcement
      )
    ).toEqual([EngagementEnforcement.Soft, EngagementEnforcement.Hard]);
  });

  it('shows to everyone or one audience, and gives back the list the API keeps', () => {
    expect(fromRuleValues(rule({ audiences: [] })).audience).toBe('EVERYONE');
    expect(
      fromRuleValues(rule({ audiences: [EngagementAudience.Members] })).audience
    ).toBe(EngagementAudience.Members);

    expect(
      toRuleValues(
        engagementRuleSchema.parse(
          fromRuleValues(rule({ audiences: [EngagementAudience.Anonymous] }))
        )
      ).audiences
    ).toEqual([EngagementAudience.Anonymous]);
    expect(
      toRuleValues(engagementRuleSchema.parse(fromRuleValues(rule()))).audiences
    ).toEqual([]);
  });

  it('turns the priority into a switch to show the rule first', () => {
    expect(fromRuleValues(rule({ priority: 10 })).showFirst).toBe(true);
    expect(
      toRuleValues(
        engagementRuleSchema.parse({
          ...fromRuleValues(rule()),
          showFirst: true,
        })
      ).priority
    ).toBe(10);
  });

  it('keeps the image as a whole and its id, and empty texts as null', () => {
    const image = { id: 'image-1' } as never;
    const values = rule({
      stages: [
        stageDefaults({
          image,
          imageId: 'image-1',
          title: 'Hello',
          actions: [actionDefaults({ url: 'https://example.com' })],
        }),
      ],
    });
    const [stage] = toRuleValues(
      engagementRuleSchema.parse({
        ...fromRuleValues(values),
        stages: fromRuleValues(values).stages?.map(stage => ({
          ...stage,
          cta: '',
          text: '',
        })),
      })
    ).stages;

    expect(stage).toMatchObject({
      image,
      imageId: 'image-1',
      title: 'Hello',
      cta: null,
      text: null,
    });
    expect(stage.actions).toEqual([
      actionDefaults({ url: 'https://example.com' }),
    ]);
  });

  it('gives back every preset as it came in', () => {
    for (const preset of Object.values(ENGAGEMENT_PRESETS)) {
      const values = { ...preset(), name: 'Preset' };

      expect(
        toRuleValues(engagementRuleSchema.parse(fromRuleValues(values)))
      ).toEqual(values);
    }
  });

  it('needs a name', () => {
    expect(issuesOf(rule({ name: ' ' })).map(({ path }) => path)).toContain(
      'name'
    );
  });

  it('refuses inconsistent stages at their fields, with the codes of the server', () => {
    expect(
      issuesOf(
        rule({
          stages: [
            hardStage({ afterArticles: 4 }),
            stageDefaults({ afterArticles: 2 }),
          ],
        })
      )
    ).toEqual(
      expect.arrayContaining([
        {
          path: 'stages.0.hard',
          message: 'engagement.validation.hardNotLast',
        },
        {
          path: 'stages.1.afterArticles',
          message: 'engagement.validation.ascending',
          params: { step: 1, count: 4 },
        },
      ])
    );
  });

  it('only takes key=value utm params for readers from a link', () => {
    expect(
      issuesOf(
        rule({
          audiences: [EngagementAudience.Utm],
          audienceUtm: ['newsletter'],
        })
      )
    ).toContainEqual({
      path: 'audienceUtm',
      message: 'engagement.validation.utmFormat',
    });
  });

  it('needs the url of an action that leads away', () => {
    expect(
      issuesOf(
        rule({
          stages: [
            stageDefaults({
              actions: [
                actionDefaults({
                  type: EngagementActionType.Url,
                  role: EngagementActionRole.Primary,
                  url: '',
                }),
              ],
            }),
          ],
        })
      )
    ).toContainEqual({
      path: 'stages.0.actions.0.url',
      message: 'engagement.validation.required',
    });
  });

  it('accepts a newsletter wall, which needs no action', () => {
    expect(
      issuesOf(
        rule({
          goal: EngagementGoal.Newsletter,
          stages: [
            hardStage({
              placement: EngagementPlacement.Cutoff,
              requirement: EngagementRequirement.Newsletter,
            }),
          ],
        })
      )
    ).toEqual([]);
  });
});

describe('engagementRuleSchema in collaboration', () => {
  it('keeps the stages, with their markup and embedded pages, out of the shared doc', () => {
    const shared = formLeafPaths(engagementRuleSchema);

    expect(shared).toContain('name');
    expect(shared).not.toContain('stages');
  });
});
