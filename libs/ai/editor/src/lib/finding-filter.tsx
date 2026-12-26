import styled from '@emotion/styled';
import {
  Button,
  Checkbox,
  FormControlLabel,
  Slider,
  Typography,
} from '@mui/material';
import { MultiSelectFilter } from '@wepublish/ui/editor';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { MdFilterList } from 'react-icons/md';

import { isResolved, RELEVANCE_STEP } from './review';
import type { EditorialAgentReview } from './use-editorial-agent-review';

export const FindingFilterWrapper = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1.5)};
  padding: ${({ theme }) => theme.spacing(1.5, 2)};
  border-radius: ${({ theme }) => theme.shape.borderRadius}px;
  background-color: ${({ theme }) => theme.vars.palette.action.hover};
`;

export const FindingFilterHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(1)};
  min-height: 2rem;

  svg {
    font-size: 1.25rem;
  }
`;

export const FindingFilterTitle = styled.span`
  font-weight: 600;
`;

export const FindingFilterFields = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
  align-items: start;
  gap: ${({ theme }) => theme.spacing(1.5, 3)};
`;

export const FindingFilterSlider = styled.div`
  padding-inline: ${({ theme }) => theme.spacing(1)};
`;

export const FindingFilterSubAgents = styled(MultiSelectFilter)`
  min-width: 0;
  background-color: ${({ theme }) => theme.vars.palette.background.paper};
`;

export const FindingFilterResult = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing(0, 2)};
  color: ${({ theme }) => theme.vars.palette.text.secondary};
`;

export type FindingFilterControlsProps = {
  review: Pick<
    EditorialAgentReview,
    | 'run'
    | 'entries'
    | 'shown'
    | 'filter'
    | 'setMinRelevance'
    | 'setSubAgents'
    | 'setShowResolved'
    | 'showAll'
  >;
};

export function FindingFilterControls({
  review: {
    run,
    entries,
    shown,
    filter: { minRelevance, subAgents, showResolved },
    setMinRelevance,
    setSubAgents,
    setShowResolved,
    showAll,
  },
}: FindingFilterControlsProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const relevanceId = useId();
  const resolved = entries.filter(isResolved).length;
  const listed =
    showResolved ? entries : entries.filter(entry => !isResolved(entry));
  const options = (run?.subAgentRuns ?? [])
    .filter(
      ({ name }) =>
        subAgents.includes(name) ||
        listed.some(({ subAgent }) => subAgent === name)
    )
    .map(({ name }) => {
      const count = listed.filter(
        ({ subAgent, finding }) =>
          subAgent === name && finding.relevance >= minRelevance
      ).length;

      return { value: name, label: `${name} (${count})` };
    });

  return (
    <FindingFilterWrapper
      role="group"
      aria-labelledby={titleId}
    >
      <FindingFilterHeader>
        <MdFilterList aria-hidden />

        <FindingFilterTitle id={titleId}>
          {t('editorialAgent.review.filter')}
        </FindingFilterTitle>

        {shown.length < listed.length && (
          <Button
            size="small"
            variant="text"
            onClick={showAll}
            sx={{ marginLeft: 'auto' }}
          >
            {t('editorialAgent.review.showAll')}
          </Button>
        )}
      </FindingFilterHeader>

      <FindingFilterFields>
        <div>
          <Typography
            id={relevanceId}
            variant="body2"
          >
            {t('editorialAgent.review.relevanceFrom', {
              relevance: minRelevance,
            })}
          </Typography>

          <FindingFilterSlider>
            <Slider
              size="small"
              min={0}
              max={100}
              step={RELEVANCE_STEP}
              value={minRelevance}
              aria-labelledby={relevanceId}
              onChange={(_, value) => setMinRelevance(Number(value))}
            />
          </FindingFilterSlider>
        </div>

        <FindingFilterSubAgents
          options={options}
          value={[...subAgents]}
          onChange={setSubAgents}
          label={t('editorialAgent.review.filterSubAgents')}
          placeholder={t('editorialAgent.review.allSubAgents')}
        />
      </FindingFilterFields>

      <FindingFilterResult>
        <Typography
          variant="body2"
          role="status"
        >
          {t('editorialAgent.review.shown', {
            shown: shown.length,
            count: listed.length,
          })}
        </Typography>

        {resolved > 0 && (
          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={showResolved}
                onChange={event => setShowResolved(event.target.checked)}
              />
            }
            label={t('editorialAgent.review.showResolved', { count: resolved })}
            slotProps={{ typography: { variant: 'body2' } }}
            sx={{ marginRight: 0 }}
          />
        )}
      </FindingFilterResult>
    </FindingFilterWrapper>
  );
}
