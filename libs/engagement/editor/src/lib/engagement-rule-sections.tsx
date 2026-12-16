import { useQuery } from '@apollo/client/react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  Link,
  Typography,
} from '@mui/material';
import {
  EngagementAudience,
  EngagementGoal,
  EngagementRulesDocument,
  NewsletterSignupProblemDocument,
} from '@wepublish/editor/api';
import { type FormValues, editorForm } from '@wepublish/form/editor';
import { InfoTooltip } from '@wepublish/ui/editor';
import { useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { EngagementConflictNotice } from './engagement-conflict-notice';
import { findConflicts } from './engagement-conflicts';
import { EngagementRuleOverview } from './engagement-rule-overview';
import {
  AudienceChoice,
  EVERYONE,
  engagementRuleSchema,
  toRuleValues,
} from './engagement-rule.schema';
import {
  engagementRuleToValues,
  showsFirst,
  usesNewsletterSignup,
} from './engagement-rule-values';
import { StageSummary } from './stage-summary';

type RuleForm = FormValues<typeof engagementRuleSchema>;

const { Field } = editorForm.fieldsFor(engagementRuleSchema);

const capitalized = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

export const useAudienceLabel = () => {
  const { t } = useTranslation();

  return (audience: string) =>
    capitalized(
      t(`engagement.audience.${audience === EVERYONE ? 'everyone' : audience}`)
    );
};

function OptionLabel({ text, info }: { text: string; info?: string }) {
  return info ?
      <>
        {text} <InfoTooltip text={info} />
      </>
    : text;
}

function GoalLabel({ goal }: { goal: EngagementGoal }) {
  const { t } = useTranslation();

  return (
    <OptionLabel
      text={t(`engagement.goal.${goal}`)}
      info={t(`engagement.goal.${goal}Info`)}
    />
  );
}

function AudienceLabel({ audience }: { audience: string }) {
  const { t } = useTranslation();
  const labelOf = useAudienceLabel();

  return (
    <OptionLabel
      text={labelOf(audience)}
      info={
        audience === EVERYONE ? undefined : (
          t(`engagement.audience.${audience}Info`)
        )
      }
    />
  );
}

export const goalLabel = (goal: unknown) => (
  <GoalLabel goal={goal as EngagementGoal} />
);

export const audienceLabel = (audience: unknown) => (
  <AudienceLabel audience={String(audience)} />
);

/** "Show to" offers no audience that is excluded. */
export const shownToOptions = ({ excludedAudiences }: RuleForm) =>
  Object.values(AudienceChoice).filter(
    audience =>
      !(excludedAudiences ?? []).includes(audience as EngagementAudience)
  );

/** Readers would give their email, but it would reach no Mailchimp audience. */
export const NewsletterSignupWarning = () => {
  const { t } = useTranslation();
  const { data } = useQuery(NewsletterSignupProblemDocument, {
    fetchPolicy: 'cache-and-network',
  });
  const problem = data?.newsletterSignupProblem;

  if (!problem) {
    return null;
  }

  return (
    <Alert
      severity="warning"
      data-testid="newsletter-signup-problem"
    >
      {t(`engagement.form.newsletterProblem.${problem}`)}{' '}
      <Link
        component={RouterLink}
        to="/integrations/mailchimp-sync"
      >
        {t('engagement.form.newsletterProblemLink')}
      </Link>
    </Alert>
  );
};

/** The rule as it is being edited, and the other rules it competes with. */
const useRuleConflicts = () => {
  const { id } = useParams();
  const { control } = useFormContext<RuleForm>();
  const rule = toRuleValues(useWatch({ control }) as RuleForm);
  const { data } = useQuery(EngagementRulesDocument);
  const rules = data?.engagementRules ?? [];
  const self = rules.find(other => other.id === id);
  const conflicts = findConflicts(
    { ...rule, id, createdAt: self?.createdAt },
    rules.map(other => ({
      ...other,
      stages: engagementRuleToValues(other).stages,
    }))
  );

  return { rule, conflicts };
};

/**
 * Under the goal: what it asks of readers, and — only while the rule competes
 * with another one for the same spot — with which, and whether to show it first.
 */
export function GoalNotes() {
  const { t } = useTranslation();
  const { rule, conflicts } = useRuleConflicts();
  const undecided = conflicts.some(({ settled }) => !settled);
  const showFirst = <Field name="showFirst" />;

  return (
    <>
      {rule.goal === EngagementGoal.Newsletter && (
        <Alert
          severity="info"
          data-testid="newsletter-note"
        >
          {t('engagement.form.newsletterNote')}
        </Alert>
      )}

      {usesNewsletterSignup(rule.stages) && <NewsletterSignupWarning />}

      {!undecided && !showsFirst(rule.priority) ?
        <EngagementConflictNotice conflicts={conflicts} />
      : conflicts.length ?
        <EngagementConflictNotice conflicts={conflicts}>
          <Box sx={{ mt: 1 }}>{showFirst}</Box>
        </EngagementConflictNotice>
      : showFirst}

      {rule.stages.length > 0 && (
        <Typography
          variant="body2"
          component="div"
          color="text.secondary"
        >
          <StageSummary
            rule={rule}
            testId="rule-summary"
          />
        </Typography>
      )}
    </>
  );
}

/** What the rule will do, step by step. */
export function RuleOverview() {
  const { rule, conflicts } = useRuleConflicts();

  return (
    <EngagementRuleOverview
      rule={rule}
      conflicts={conflicts}
    />
  );
}

export function OverviewButton() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="text"
        onClick={() => setOpen(true)}
      >
        {t('engagement.view.overview')}
      </Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        fullWidth
        maxWidth="md"
      >
        <DialogContent>{open && <RuleOverview />}</DialogContent>
        <DialogActions>
          <Button
            variant="text"
            onClick={() => setOpen(false)}
          >
            {t('close')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
