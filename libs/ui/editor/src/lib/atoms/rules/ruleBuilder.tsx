import styled from '@emotion/styled';
import { Button, IconButton, MenuItem, TextField } from '@mui/material';
import { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { MdAdd, MdDelete } from 'react-icons/md';

import { IconButtonTooltip } from '../iconButtonTooltip';
import {
  newCondition,
  newGroup,
  RULE_COMBINATORS,
  RuleCombinator,
  RuleCondition,
  RuleFieldCodec,
  RuleGroup,
  RuleNode,
} from './rules';

export type RuleValuesProps = {
  values: string[];
  labels: Record<string, string>;
  label: string;
  onChange(values: string[]): void;
};

export type RuleFieldDefinition = RuleFieldCodec & {
  label: string;
  operatorLabels: Record<string, string>;
  renderValues(props: RuleValuesProps): ReactNode;
};

export type RuleBuilderProps = {
  'aria-labelledby'?: string;
  value: RuleGroup;
  fields: RuleFieldDefinition[];
  maxDepth?: number;
  onChange(value: RuleGroup): void;
};

export const RuleGroupBox = styled('div')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1.5)};
  padding: ${({ theme }) => theme.spacing(1.5)};
  border: 1px solid ${({ theme }) => theme.vars.palette.divider};
  border-radius: calc(${({ theme }) => theme.shape.borderRadius}px * 0.75);
`;

export const RuleRow = styled('div')`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing(1)};
  align-items: flex-start;
`;

export const RuleSelectCell = styled('div')`
  flex: 1 1 140px;
`;

export const RuleValuesCell = styled('div')`
  flex: 3 1 240px;
`;

export const RuleActions = styled('div')`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing(1)};
`;

const useCombinatorLabels = (): Record<RuleCombinator, string> => {
  const { t } = useTranslation();

  return {
    AND: t('ruleBuilder.allOf'),
    OR: t('ruleBuilder.anyOf'),
    NOT: t('ruleBuilder.noneOf'),
  };
};

const startCondition = (fields: RuleFieldDefinition[]) =>
  newCondition(fields[0].field, fields[0].operators[0]);

type RuleConditionViewProps = {
  condition: RuleCondition;
  fields: RuleFieldDefinition[];
  onChange(condition: RuleCondition): void;
  onRemove(): void;
};

function RuleConditionView({
  condition,
  fields,
  onChange,
  onRemove,
}: RuleConditionViewProps) {
  const { t } = useTranslation();
  const field =
    fields.find(({ field }) => field === condition.field) ?? fields[0];

  return (
    <RuleRow
      role="group"
      aria-label={t('ruleBuilder.condition')}
    >
      <RuleSelectCell>
        <TextField
          select
          size="small"
          fullWidth
          label={t('ruleBuilder.field')}
          value={field.field}
          onChange={event => {
            const next =
              fields.find(({ field }) => field === event.target.value) ??
              fields[0];

            onChange({
              ...condition,
              field: next.field,
              operator: next.operators[0],
              values: [],
              labels: undefined,
            });
          }}
        >
          {fields.map(option => (
            <MenuItem
              key={option.field}
              value={option.field}
            >
              {option.label}
            </MenuItem>
          ))}
        </TextField>
      </RuleSelectCell>

      <RuleSelectCell>
        <TextField
          select
          size="small"
          fullWidth
          label={t('ruleBuilder.operator')}
          value={condition.operator}
          onChange={event =>
            onChange({ ...condition, operator: event.target.value })
          }
        >
          {field.operators.map(operator => (
            <MenuItem
              key={operator}
              value={operator}
            >
              {field.operatorLabels[operator] ?? operator}
            </MenuItem>
          ))}
        </TextField>
      </RuleSelectCell>

      <RuleValuesCell>
        {field.renderValues({
          values: condition.values,
          labels: condition.labels ?? {},
          label: t('ruleBuilder.values'),
          onChange: values => onChange({ ...condition, values }),
        })}
      </RuleValuesCell>

      <IconButtonTooltip caption={t('ruleBuilder.removeCondition')}>
        <IconButton
          size="small"
          color="error"
          aria-label={t('ruleBuilder.removeCondition')}
          onClick={onRemove}
        >
          <MdDelete />
        </IconButton>
      </IconButtonTooltip>
    </RuleRow>
  );
}

type RuleGroupViewProps = {
  labelledBy?: string;
  group: RuleGroup;
  fields: RuleFieldDefinition[];
  depth: number;
  maxDepth: number;
  onChange(group: RuleGroup): void;
  onRemove?(): void;
};

function RuleGroupView({
  labelledBy,
  group,
  fields,
  depth,
  maxDepth,
  onChange,
  onRemove,
}: RuleGroupViewProps) {
  const { t } = useTranslation();
  const combinatorLabels = useCombinatorLabels();

  const replaceChild = (index: number, child: RuleNode) =>
    onChange({
      ...group,
      children: group.children.map((current, position) =>
        position === index ? child : current
      ),
    });

  const removeChild = (index: number) =>
    onChange({
      ...group,
      children: group.children.filter((_, position) => position !== index),
    });

  const addChild = (child: RuleNode) =>
    onChange({ ...group, children: [...group.children, child] });

  return (
    <RuleGroupBox
      role="group"
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : t('ruleBuilder.group')}
    >
      <RuleRow>
        <RuleSelectCell>
          <TextField
            select
            size="small"
            fullWidth
            label={t('ruleBuilder.combinator')}
            value={group.combinator}
            onChange={event =>
              onChange({
                ...group,
                combinator: event.target.value as RuleCombinator,
              })
            }
          >
            {RULE_COMBINATORS.map(combinator => (
              <MenuItem
                key={combinator}
                value={combinator}
              >
                {combinatorLabels[combinator]}
              </MenuItem>
            ))}
          </TextField>
        </RuleSelectCell>

        {onRemove && (
          <IconButtonTooltip caption={t('ruleBuilder.removeGroup')}>
            <IconButton
              size="small"
              color="error"
              aria-label={t('ruleBuilder.removeGroup')}
              onClick={onRemove}
            >
              <MdDelete />
            </IconButton>
          </IconButtonTooltip>
        )}
      </RuleRow>

      {group.children.map((child, index) =>
        child.kind === 'condition' ?
          <RuleConditionView
            key={child.key}
            condition={child}
            fields={fields}
            onChange={next => replaceChild(index, next)}
            onRemove={() => removeChild(index)}
          />
        : <RuleGroupView
            key={child.key}
            group={child}
            fields={fields}
            depth={depth + 1}
            maxDepth={maxDepth}
            onChange={next => replaceChild(index, next)}
            onRemove={() => removeChild(index)}
          />
      )}

      <RuleActions>
        <Button
          variant="text"
          size="small"
          startIcon={<MdAdd />}
          onClick={() => addChild(startCondition(fields))}
        >
          {t('ruleBuilder.addCondition')}
        </Button>

        {depth < maxDepth && (
          <Button
            variant="text"
            size="small"
            startIcon={<MdAdd />}
            onClick={() => addChild(newGroup('AND', [startCondition(fields)]))}
          >
            {t('ruleBuilder.addGroup')}
          </Button>
        )}
      </RuleActions>
    </RuleGroupBox>
  );
}

export function RuleBuilder({
  'aria-labelledby': labelledBy,
  value,
  fields,
  maxDepth = 3,
  onChange,
}: RuleBuilderProps) {
  return (
    <RuleGroupView
      labelledBy={labelledBy}
      group={value}
      fields={fields}
      depth={1}
      maxDepth={maxDepth}
      onChange={onChange}
    />
  );
}
