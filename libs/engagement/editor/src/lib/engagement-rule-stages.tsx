import { useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import {
  BlockTemplateListDocument,
  EngagementActionRole,
  EngagementActionType,
  EngagementGoal,
  EngagementPlacement,
} from '@wepublish/editor/api';
import {
  type FormValues,
  type ItemLayoutProps,
  editorForm,
  useArrayField,
  useField,
  useFieldErrors,
} from '@wepublish/form/editor';
import { FormFields, InfoTooltip } from '@wepublish/ui/editor';
import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useState,
} from 'react';
import { useFormContext, useFormState, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  MdAdd,
  MdDelete,
  MdEdit,
  MdExpandLess,
  MdExpandMore,
} from 'react-icons/md';
import {
  engagementRuleSchema,
  requirementForGoal,
  toFormStage,
  toRuleValues,
} from './engagement-rule.schema';
import {
  actionDefaults,
  actionTakesUrl,
  isHard,
  outOfOrderAfter,
  stageDefaults,
} from './engagement-rule-values';
import { summarizeStages } from './summarize-rule';

type RuleForm = FormValues<typeof engagementRuleSchema>;
type FormStage = NonNullable<RuleForm['stages']>[number];

const Stage = editorForm.fieldsFor(engagementRuleSchema, 'stages.*');
const Action = editorForm.fieldsFor(engagementRuleSchema, 'stages.*.actions.*');

/** Item layouts of the actions get no index of their stage. */
const StageIndex = createContext(0);

export const FieldRow = styled('div')`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: ${({ theme }) => theme.spacing(2)};
  align-items: start;
`;

const StageAccordion = styled(Accordion)`
  overflow: initial;

  &::before {
    display: none;
  }
`;

const MORE_OPTIONS = [
  'cta',
  'image',
  'html',
  'embedUrl',
  'hideForMinutes',
  'delaySeconds',
] as const;

const useStages = () => {
  const { control } = useFormContext<RuleForm>();
  const [goal, stages] = useWatch({ control, name: ['goal', 'stages'] });

  return { goal, stages: stages ?? [] };
};

/** The stages, with a new one added before the stage that cuts the article. */
export function StagesField() {
  const { t } = useTranslation();
  const { items, renderItem } = useArrayField();
  const { getValues, setValue } = useFormContext<RuleForm>();
  const { goal } = useStages();

  const addStage = () => {
    const { stages } = toRuleValues(getValues());
    const last = stages.at(-1);
    const at = last && isHard(last) ? stages.length - 1 : stages.length;
    const before = stages[at - 1];
    const after = stages[at];
    const afterArticles =
      !before ? 0
      : after ? Math.floor((before.afterArticles + after.afterArticles) / 2)
      : before.afterArticles + 2;
    const stage = stageDefaults({
      afterArticles,
      actions: [
        actionDefaults({
          type:
            goal === EngagementGoal.Newsletter ?
              EngagementActionType.Newsletter
            : EngagementActionType.Membership,
        }),
      ],
    });

    setValue(
      'stages',
      [...stages.slice(0, at), stage, ...stages.slice(at)].map(toFormStage),
      { shouldDirty: true }
    );
  };

  return (
    <Stack
      spacing={2}
      useFlexGap
      data-testid="stages"
    >
      {items.map(({ key, index }) => (
        <Fragment key={key}>{renderItem(index)}</Fragment>
      ))}

      {goal !== EngagementGoal.Announcement && (
        <Box>
          <Button
            variant="outlined"
            startIcon={<MdAdd />}
            onClick={addStage}
          >
            {t('engagement.form.addStage')}
          </Button>
        </Box>
      )}
    </Stack>
  );
}

export function StageLayout({ index, count, remove }: ItemLayoutProps) {
  const { t } = useTranslation();
  const { getValues, setValue, control } = useFormContext<RuleForm>();
  const { goal, stages } = useStages();
  const { submitCount } = useFormState({ control });
  const stage: Partial<FormStage> = stages[index] ?? {};
  const errors = useFieldErrors(`stages.${index}`);
  const moreErrors = useFieldErrors(
    MORE_OPTIONS.map(key => `stages.${index}.${key}`)
  );
  const rule = toRuleValues({ goal, stages });
  const announcement = goal === EngagementGoal.Announcement;
  const previous =
    announcement ? undefined : outOfOrderAfter(rule.stages, index);
  const orderProblem =
    previous &&
    t('engagement.validation.ascending', {
      step: index,
      count: previous.afterArticles,
    });
  const summary = summarizeStages(rule, t)[index];
  const hasErrors = errors.length > 0 || !!orderProblem;
  const isLast = index === count - 1;
  const hard = stage.hard === true;
  const banner = stage.placement === EngagementPlacement.Banner;
  // A block template replaces the texts, the title and buttons stay.
  const fromTemplate = !!stage.blockTemplateId;
  const [expanded, setExpanded] = useState(true);
  const [moreOptions, setMoreOptions] = useState(() =>
    Boolean(
      stage.cta ||
      stage.image ||
      stage.html ||
      stage.embedUrl ||
      stage.delaySeconds ||
      (stage.hideForMinutes ?? 1440) !== stageDefaults().hideForMinutes
    )
  );
  const [seenSubmitCount, setSeenSubmitCount] = useState(submitCount);

  // A collapsed stage would hide why saving failed.
  if (submitCount !== seenSubmitCount) {
    setSeenSubmitCount(submitCount);

    if (hasErrors) {
      setExpanded(true);
    }

    if (moreErrors.length) {
      setMoreOptions(true);
    }
  }

  const setHard = (makeHard: boolean) => {
    const current = getValues(`stages.${index}`);

    setValue(`stages.${index}.hard`, makeHard);
    setValue(
      `stages.${index}.requirement`,
      makeHard ?
        (current.requirement ?? requirementForGoal(getValues('goal')))
      : null
    );
    setValue(
      `stages.${index}.previewBlocks`,
      makeHard ? (current.previewBlocks ?? 3) : null
    );
    setValue(`stages.${index}.dismissible`, !makeHard);
  };

  const placements = Object.values(EngagementPlacement).filter(
    placement =>
      placement !== EngagementPlacement.Cutoff ||
      (!announcement && (isLast || stage.placement === placement))
  );

  return (
    <StageIndex.Provider value={index}>
      <StageAccordion
        variant="outlined"
        disableGutters
        expanded={expanded}
        onChange={(_event, isExpanded) => setExpanded(isExpanded)}
        data-testid={`stage-${index}`}
      >
        <AccordionSummary expandIcon={<MdExpandMore />}>
          <Box sx={{ minWidth: 0 }}>
            <Typography
              variant="h4"
              component="span"
              sx={{ display: 'block' }}
              color={hasErrors ? 'error' : undefined}
            >
              {announcement ?
                t('engagement.form.message')
              : t('engagement.form.stage', { number: index + 1 })}
            </Typography>

            {(orderProblem || summary) && (
              <Typography
                variant="body2"
                component="span"
                color={orderProblem ? 'error' : 'text.secondary'}
                sx={{
                  display: 'block',
                  '&::first-letter': { textTransform: 'uppercase' },
                }}
              >
                {orderProblem || summary}
              </Typography>
            )}
          </Box>
        </AccordionSummary>

        <AccordionDetails>
          <FormFields>
            <FieldRow>
              <Stage.Field
                name="afterArticles"
                hidden={announcement}
              />
              <Stage.Field
                name="placement"
                options={placements}
                onValueChange={placement => {
                  // Only a cutoff restricts the article.
                  if (hard && placement !== EngagementPlacement.Cutoff) {
                    setHard(false);
                  }
                }}
              />
            </FieldRow>

            <Stage.Field
              name="hard"
              hidden={
                announcement ||
                !(
                  hard ||
                  (isLast && stage.placement === EngagementPlacement.Cutoff)
                )
              }
              onValueChange={checked => setHard(checked === true)}
            />

            {hard && (
              <FieldRow>
                <Stage.Field name="requirement" />
                <Stage.Field name="previewBlocks" />
              </FieldRow>
            )}

            <Stage.Field name="title" />
            <Stage.Field name="blockTemplateId" />
            <Stage.Field
              name="description"
              hidden={fromTemplate}
            />
            <Stage.Field
              name="text"
              hidden={fromTemplate || !banner}
            />
            <Stage.Field
              name="dismissible"
              hidden={hard}
            />
            <Stage.Field
              name="collapsible"
              hidden={!(banner && stage.dismissible)}
            />
            <Stage.Field
              name="actions"
              props={{ addLabel: 'engagement.form.addAction', sortable: false }}
            />

            {stage.placement === EngagementPlacement.Modal &&
              !stage.dismissible &&
              !(stage.actions ?? []).some(
                action => action?.role !== EngagementActionRole.Cancel
              ) && (
                <Alert severity="warning">
                  {t('engagement.form.noWayOut')}
                </Alert>
              )}

            <Box>
              <Button
                variant="text"
                size="small"
                aria-expanded={moreOptions}
                endIcon={moreOptions ? <MdExpandLess /> : <MdExpandMore />}
                onClick={() => setMoreOptions(!moreOptions)}
              >
                {t('engagement.form.moreOptions')}
              </Button>
            </Box>

            {moreOptions && (
              <>
                <Stage.Field
                  name="cta"
                  hidden={fromTemplate}
                />
                <Stage.Field
                  name="image"
                  hidden={fromTemplate}
                />
                <Stage.Field
                  name="html"
                  hidden={fromTemplate}
                />
                <Stage.Field
                  name="embedUrl"
                  hidden={fromTemplate || !banner}
                />
                {!hard && (
                  <FieldRow>
                    <Stage.Field
                      name="hideForMinutes"
                      disabled={!stage.dismissible}
                    />
                    <Stage.Field name="delaySeconds" />
                  </FieldRow>
                )}
              </>
            )}

            {!announcement && count > 1 && (
              <Box>
                <Button
                  variant="text"
                  color="error"
                  startIcon={<MdDelete />}
                  onClick={remove}
                >
                  {t('engagement.form.removeStage')}
                </Button>
              </Box>
            )}
          </FormFields>
        </AccordionDetails>
      </StageAccordion>
    </StageIndex.Provider>
  );
}

export function ActionLayout({ index }: ItemLayoutProps) {
  const stageIndex = useContext(StageIndex);
  const { control } = useFormContext<RuleForm>();
  const [action, placement] = useWatch({
    control,
    name: [
      `stages.${stageIndex}.actions.${index}`,
      `stages.${stageIndex}.placement`,
    ],
  });
  const type = action?.type ?? EngagementActionType.Url;

  return (
    <FieldRow>
      <Action.Field name="type" />
      <Action.Field name="role" />
      <Action.Field name="label" />
      <Action.Field
        name="url"
        hidden={
          !actionTakesUrl({
            type,
            role: action?.role ?? EngagementActionRole.Primary,
          })
        }
        helperText={
          (
            type === EngagementActionType.Newsletter &&
            placement !== EngagementPlacement.Banner
          ) ?
            'engagement.form.newsletterUrlInfo'
          : undefined
        }
      />
    </FieldRow>
  );
}

/** A switch to show a block template instead of the texts, and which one. */
export function BlockTemplateField() {
  const { t } = useTranslation();
  const { ref, ...field } = useField<string | null | undefined>();
  const { data, refetch } = useQuery(BlockTemplateListDocument, {
    variables: { take: 100 },
    fetchPolicy: 'cache-and-network',
  });
  const templates = data?.blockTemplates.nodes ?? [];
  const value = field.value || null;

  // Templates are edited in a new tab: back here, the list may have changed.
  useEffect(() => {
    const reload = () => refetch().catch(() => undefined);

    window.addEventListener('focus', reload);

    return () => window.removeEventListener('focus', reload);
  }, [refetch]);

  return (
    <>
      <FormControlLabel
        control={
          <Switch
            checked={!!value}
            disabled={field.disabled || (!value && !templates.length)}
            onChange={(_event, checked) =>
              field.onChange((checked && templates[0]?.id) || null)
            }
            slotProps={{ input: { ref } }}
          />
        }
        label={
          <>
            {field.label}{' '}
            <InfoTooltip text={t('engagement.form.useBlockTemplateInfo')} />
          </>
        }
      />

      {!templates.length && !value && data && (
        <Typography
          variant="body2"
          color="text.secondary"
        >
          {t('engagement.form.noBlockTemplates')}
        </Typography>
      )}

      {!!value && (
        <TextField
          select
          label={t('engagement.form.blockTemplate')}
          value={templates.length ? value : ''}
          onChange={event => field.onChange(event.target.value)}
          fullWidth
        >
          {templates.map(({ id, name }) => (
            <MenuItem
              key={id}
              value={id}
            >
              {name}
            </MenuItem>
          ))}
        </TextField>
      )}

      <Stack
        direction="row"
        sx={{ flexWrap: 'wrap', gap: 1 }}
      >
        {!!value && (
          <Button
            variant="text"
            startIcon={<MdEdit />}
            href={`/block-content/templates/edit/${value}`}
            target="_blank"
          >
            {t('blocks.blockTemplate.editTemplate')}
          </Button>
        )}

        <Button
          variant="text"
          startIcon={<MdAdd />}
          href="/block-content/templates/create"
          target="_blank"
        >
          {t('engagement.form.newBlockTemplate')}
        </Button>
      </Stack>
    </>
  );
}
