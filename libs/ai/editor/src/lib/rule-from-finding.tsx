import styled from '@emotion/styled';
import { Alert, Button, CircularProgress, Typography } from '@mui/material';
import { createContext, useContext, useEffect } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { MdAutoAwesome } from 'react-icons/md';

import { RuleListSource } from './rule-list-parts';
import type { RuleFromFinding } from './use-editorial-agent-review';

export const RuleFromFindingContext = createContext<RuleFromFinding | null>(
  null
);

export const RuleDraftNote = styled.div`
  display: grid;
  justify-items: start;
  gap: ${({ theme }) => theme.spacing(1)};
`;

export const RuleDraftStatus = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(1)};
  color: ${({ theme }) => theme.vars.palette.text.secondary};
`;

export function RuleFindingSection() {
  const newRule = useContext(RuleFromFindingContext);

  if (!newRule) {
    return null;
  }

  const { quote, message } = newRule.finding;

  return (
    <RuleListSource>
      {quote && (
        <>
          <q>{quote}</q>{' '}
        </>
      )}
      <span>{message}</span>
    </RuleListSource>
  );
}

export function RuleDraftSection() {
  const { t } = useTranslation();
  const draft = useContext(RuleFromFindingContext)?.draft;
  const { getValues, resetField, setValue } = useFormContext();
  const text = useWatch({ name: 'text' });
  const drafted = draft?.status === 'drafted' ? draft.text : undefined;

  // As the starting point of the form, so that closing it asks nothing. What
  // someone has written in the meantime stays.
  useEffect(() => {
    if (drafted && !getValues('text')) {
      resetField('text', { defaultValue: drafted });
    }
  }, [drafted, getValues, resetField]);

  return (
    <RuleDraftNote>
      <RuleDraftStatus role="status">
        {draft?.status === 'drafting' && (
          <>
            <CircularProgress
              size={16}
              aria-hidden
            />
            <Typography variant="body2">
              {t('editorialAgent.rule.drafting')}
            </Typography>
          </>
        )}

        {drafted && (
          <Typography variant="body2">
            {t('editorialAgent.rule.drafted')}
          </Typography>
        )}

        {draft?.status === 'failed' && (
          <Alert severity="info">{t('editorialAgent.rule.draftFailed')}</Alert>
        )}
      </RuleDraftStatus>

      {drafted && text !== drafted && (
        <>
          <Typography variant="body2">{drafted}</Typography>

          <Button
            size="small"
            variant="text"
            startIcon={<MdAutoAwesome />}
            onClick={() =>
              setValue('text', drafted, {
                shouldDirty: true,
                shouldTouch: true,
                shouldValidate: true,
              })
            }
          >
            {t('editorialAgent.rule.useDraft')}
          </Button>
        </>
      )}

      <Typography
        variant="body2"
        sx={{ color: 'text.secondary' }}
      >
        {t('editorialAgent.rule.fromFindingInfo')}
      </Typography>
    </RuleDraftNote>
  );
}
