import { useMutation } from '@apollo/client/react';
import styled from '@emotion/styled';
import { Button, Typography } from '@mui/material';
import {
  type EditorialAgentRuleFragment,
  DecideEditorialAgentRulesDocument,
} from '@wepublish/editor/api';
import {
  enqueueSnackbar,
  humanizeError,
  IconButton,
  IconButtonTooltip,
} from '@wepublish/ui/editor';
import { useTranslation } from 'react-i18next';
import { MdCheck, MdClose, MdEdit } from 'react-icons/md';
import { Link as RouterLink } from 'react-router-dom';

import {
  RuleListActions,
  RuleListBody,
  RuleListItem,
  RuleListItems,
  RuleListText,
} from './rule-list-parts';

export const RuleExamples = styled.span`
  display: inline-flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing(0.5, 1.5)};

  q {
    font-style: italic;
  }
`;

export const RuleEvidenceWrapper = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing(0.5, 2)};
  font-size: 0.8125rem;
  color: ${({ theme }) => theme.vars.palette.text.secondary};
  overflow-wrap: anywhere;
`;

export const HouseRuleProposalsWrapper = styled.section`
  margin-bottom: ${({ theme }) => theme.spacing(4)};
`;

export const HouseRuleProposalsHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing(1, 2)};
  max-width: 110ch;
  margin-bottom: ${({ theme }) => theme.spacing(0.5)};
`;

type RuleEvidenceProps = {
  rule: Pick<
    EditorialAgentRuleFragment,
    'seenInArticles' | 'readArticles' | 'examples'
  >;
};

/** Where a rule was seen; nothing for a rule a person wrote. */
export function RuleEvidence({
  rule: { seenInArticles, readArticles, examples },
}: RuleEvidenceProps) {
  const { t, i18n } = useTranslation();
  const numbers = new Intl.NumberFormat(i18n.language || undefined);

  if (seenInArticles === null || readArticles === null) {
    return null;
  }

  return (
    <RuleEvidenceWrapper>
      <span>
        {t('editorialAgent.houseRules.seenIn', {
          seen: numbers.format(seenInArticles),
          read: numbers.format(readArticles),
        })}
      </span>

      {examples.length > 0 && (
        <RuleExamples>
          {examples.map(example => (
            <q key={example}>{example}</q>
          ))}
        </RuleExamples>
      )}
    </RuleEvidenceWrapper>
  );
}

const mostCommonFirst = (rules: readonly EditorialAgentRuleFragment[]) =>
  [...rules].sort(
    (left, right) => (right.seenInArticles ?? 0) - (left.seenInArticles ?? 0)
  );

export type HouseRuleProposalsProps = {
  proposals: readonly EditorialAgentRuleFragment[];
  canUpdate: boolean;
};

export function HouseRuleProposals({
  proposals,
  canUpdate,
}: HouseRuleProposalsProps) {
  const { t } = useTranslation();
  const [decide, { loading: isDeciding }] = useMutation(
    DecideEditorialAgentRulesDocument,
    {
      onError: error => {
        enqueueSnackbar(humanizeError(error), {
          variant: 'error',
          autoHideDuration: 8000,
        });
      },
    }
  );

  if (!proposals.length) {
    return null;
  }

  const rules = mostCommonFirst(proposals);

  return (
    <HouseRuleProposalsWrapper>
      <HouseRuleProposalsHeader>
        <Typography
          variant="h6"
          component="h2"
        >
          {t('editorialAgent.houseRules.proposals', { count: rules.length })}
        </Typography>

        {canUpdate && (
          <Button
            variant="contained"
            size="small"
            disabled={isDeciding}
            onClick={() =>
              decide({
                variables: { ids: rules.map(({ id }) => id), accept: true },
              })
            }
          >
            {t('editorialAgent.houseRules.acceptAll')}
          </Button>
        )}
      </HouseRuleProposalsHeader>

      <Typography
        variant="body2"
        sx={{ color: 'text.secondary', maxWidth: '80ch', marginBottom: 2 }}
      >
        {t('editorialAgent.houseRules.proposalsInfo')}
      </Typography>

      <RuleListItems
        aria-label={t('editorialAgent.houseRules.proposals', {
          count: rules.length,
        })}
      >
        {rules.map(rule => (
          <RuleListItem key={rule.id}>
            <RuleListBody>
              <RuleListText>{rule.text}</RuleListText>
              <RuleEvidence rule={rule} />
            </RuleListBody>

            {canUpdate && (
              <RuleListActions>
                <Button
                  size="small"
                  startIcon={<MdCheck />}
                  aria-label={`${t('editorialAgent.houseRules.accept')}: ${rule.text}`}
                  disabled={isDeciding}
                  onClick={() =>
                    decide({ variables: { ids: [rule.id], accept: true } })
                  }
                >
                  {t('editorialAgent.houseRules.accept')}
                </Button>

                <IconButtonTooltip caption={t('edit')}>
                  <IconButton
                    component={RouterLink}
                    to={`/editorial-assistant/rules/edit/${rule.id}`}
                    aria-label={`${t('edit')}: ${rule.text}`}
                    size="small"
                  >
                    <MdEdit />
                  </IconButton>
                </IconButtonTooltip>

                <IconButtonTooltip
                  caption={t('editorialAgent.houseRules.decline')}
                >
                  <IconButton
                    aria-label={`${t('editorialAgent.houseRules.decline')}: ${rule.text}`}
                    size="small"
                    disabled={isDeciding}
                    onClick={() =>
                      decide({ variables: { ids: [rule.id], accept: false } })
                    }
                  >
                    <MdClose />
                  </IconButton>
                </IconButtonTooltip>
              </RuleListActions>
            )}
          </RuleListItem>
        ))}
      </RuleListItems>
    </HouseRuleProposalsWrapper>
  );
}
