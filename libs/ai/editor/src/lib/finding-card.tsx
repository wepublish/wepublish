import styled from '@emotion/styled';
import { Alert, Button, Chip, Tooltip } from '@mui/material';
import { IconButton, IconButtonTooltip } from '@wepublish/ui/editor';
import { useTranslation } from 'react-i18next';
import {
  MdAutoFixHigh,
  MdCheck,
  MdChevronLeft,
  MdChevronRight,
  MdClose,
  MdNotificationsOff,
  MdUndo,
} from 'react-icons/md';

import { type AppliedEdit, type FindingEntry, toneOf } from './review';
import type { EditorialAgentReview } from './use-editorial-agent-review';

export const FindingCardWrapper = styled.article`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1.5)};
  padding: ${({ theme }) => theme.spacing(1, 2, 2)};
  border-top: 3px solid ${({ theme }) => theme.vars.palette.info.main};
  overflow-wrap: anywhere;

  &[data-tone='success'] {
    border-top-color: ${({ theme }) => theme.vars.palette.success.main};
  }

  &[data-tone='warning'] {
    border-top-color: ${({ theme }) => theme.vars.palette.warning.main};
  }

  &[data-tone='error'] {
    border-top-color: ${({ theme }) => theme.vars.palette.error.main};
  }

  p {
    margin: 0;
  }
`;

export const FindingCardHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(0.25)};
  margin-right: ${({ theme }) => theme.spacing(-1)};
  font-size: 0.75rem;
  color: ${({ theme }) => theme.vars.palette.text.secondary};
`;

export const FindingCardOrigin = styled.span`
  flex: 1 1 auto;
  min-width: 0;

  strong {
    font-weight: 600;
    color: ${({ theme }) => theme.vars.palette.text.primary};
  }

  [data-relevance] {
    white-space: nowrap;
  }
`;

export const FindingCardPosition = styled.span`
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
`;

export const FindingCardQuote = styled.blockquote`
  margin: 0;
  padding-left: ${({ theme }) => theme.spacing(1.5)};
  border-left: 2px solid ${({ theme }) => theme.vars.palette.divider};
  font-style: italic;
  color: ${({ theme }) => theme.vars.palette.text.secondary};
`;

export const FindingCardSuggestion = styled.p`
  color: ${({ theme }) => theme.vars.palette.text.secondary};

  strong {
    font-weight: 600;
  }
`;

export const FindingCardChange = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing(0.5)};
  padding: ${({ theme }) => theme.spacing(1, 1.5)};
  border-radius: calc(${({ theme }) => theme.shape.borderRadius}px * 0.75);
  background-color: rgba(
    ${({ theme }) => theme.vars.palette.success.mainChannel} / 0.1
  );

  > strong {
    font-size: 0.75rem;
    font-weight: 600;
    color: ${({ theme }) => theme.vars.palette.text.secondary};
  }

  del {
    display: block;
    color: ${({ theme }) => theme.vars.palette.text.secondary};
  }

  ins {
    display: block;
    text-decoration: none;
  }
`;

export const FindingCardActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(1)};
`;

export const FindingCardAside = styled.div`
  margin-left: auto;
`;

const EditList = ({ edits }: { edits: readonly AppliedEdit[] }) => (
  <>
    {edits.map(({ original, replacement }, index) => (
      <p key={index}>
        <del>{original}</del>
        {replacement && <ins>{replacement}</ins>}
      </p>
    ))}
  </>
);

export type FindingCardReview = Pick<
  EditorialAgentReview,
  | 'active'
  | 'arranged'
  | 'changedFindings'
  | 'canAccept'
  | 'canAddRules'
  | 'resolve'
  | 'finish'
  | 'stepComment'
  | 'closeComment'
  | 'acceptSuggestion'
  | 'changes'
  | 'applySuggestion'
  | 'ignoreFinding'
>;

export type FindingCardProps = {
  entry: FindingEntry;
  review: FindingCardReview;
};

export function FindingCard({
  entry: { finding, subAgent },
  review,
}: FindingCardProps) {
  const { t } = useTranslation();
  const { arranged, canAccept } = review;
  const tone = toneOf(finding.severity);
  const resolved = !!finding.resolvedAt;
  const position = arranged.findIndex(({ id }) => id === finding.id);
  const inText = arranged[position]?.place === 'text';
  const change = review.changes.get(finding.id);
  const applied = change?.status === 'applied' ? change : undefined;
  const drafting = change?.status === 'drafting';
  const passageChanged =
    !resolved &&
    !applied &&
    !!finding.quote &&
    !inText &&
    review.changedFindings.has(finding.id);

  return (
    <FindingCardWrapper data-tone={applied ? 'success' : tone}>
      <FindingCardHeader>
        <FindingCardOrigin>
          <strong>{t(`editorialAgent.severity.${tone}`)}</strong>
          {' · '}
          <span>{subAgent}</span>
          {' · '}
          <span data-relevance>
            {t('editorialAgent.review.relevance', {
              relevance: finding.relevance,
            })}
          </span>
        </FindingCardOrigin>

        {arranged.length > 1 && position !== -1 && (
          <>
            <IconButtonTooltip caption={t('editorialAgent.review.previous')}>
              <IconButton
                size="small"
                aria-label={t('editorialAgent.review.previous')}
                onClick={() => review.stepComment(-1)}
              >
                <MdChevronLeft />
              </IconButton>
            </IconButtonTooltip>

            <FindingCardPosition>
              {t('editorialAgent.review.position', {
                position: position + 1,
                total: arranged.length,
              })}
            </FindingCardPosition>

            <IconButtonTooltip caption={t('editorialAgent.review.next')}>
              <IconButton
                size="small"
                aria-label={t('editorialAgent.review.next')}
                onClick={() => review.stepComment(1)}
              >
                <MdChevronRight />
              </IconButton>
            </IconButtonTooltip>
          </>
        )}

        <IconButtonTooltip caption={t('close')}>
          <IconButton
            size="small"
            aria-label={t('close')}
            onClick={review.closeComment}
          >
            <MdClose />
          </IconButton>
        </IconButtonTooltip>
      </FindingCardHeader>

      {applied ?
        <FindingCardChange role="status">
          <strong>{t('editorialAgent.review.appliedChanges')}</strong>

          <EditList edits={applied.edits} />

          {applied.note && (
            <p>
              <strong>{t('editorialAgent.review.stillOpen')}</strong>{' '}
              <span>{applied.note}</span>
            </p>
          )}
        </FindingCardChange>
      : <>
          {passageChanged && (
            <div>
              <Tooltip
                describeChild
                title={t('editorialAgent.review.passageChangedInfo')}
              >
                <Chip
                  size="small"
                  variant="outlined"
                  tabIndex={0}
                  label={t('editorialAgent.review.passageChanged')}
                />
              </Tooltip>
            </div>
          )}

          {/* A passage that is found is marked right above the card. */}
          {finding.quote && !inText && (
            <FindingCardQuote>{finding.quote}</FindingCardQuote>
          )}

          <p data-finding-message>{finding.message}</p>

          {finding.replacement ?
            <FindingCardChange>
              <strong>{t('editorialAgent.review.replaceWith')}</strong>
              <span>{finding.replacement}</span>
            </FindingCardChange>
          : finding.suggestion && (
              <FindingCardSuggestion>
                <strong>{t('editorialAgent.review.suggestion')}</strong>{' '}
                <span>{finding.suggestion}</span>
              </FindingCardSuggestion>
            )
          }
        </>
      }

      {change?.status === 'declined' && !resolved && (
        <Alert severity="info">
          <strong>{t('editorialAgent.review.declined')}</strong>{' '}
          {change.note && <span>{change.note}</span>}
        </Alert>
      )}

      {change?.status === 'unplaced' && !resolved && (
        <Alert severity="warning">
          <span>{t('editorialAgent.review.applyByHand')}</span>

          <EditList edits={change.edits} />
        </Alert>
      )}

      <FindingCardActions>
        {applied && (
          <Button
            size="small"
            variant="text"
            color="inherit"
            startIcon={<MdUndo />}
            onClick={applied.undo}
          >
            {t('editorialAgent.review.undo')}
          </Button>
        )}

        {canAccept && !resolved && !applied && finding.replacement && (
          <Button
            size="small"
            variant="contained"
            startIcon={<MdCheck />}
            onClick={() => review.acceptSuggestion(finding)}
          >
            {t('editorialAgent.review.accept')}
          </Button>
        )}

        {canAccept &&
          !resolved &&
          !applied &&
          !finding.replacement &&
          finding.suggestion && (
            <Button
              size="small"
              variant="contained"
              startIcon={<MdAutoFixHigh />}
              loading={drafting}
              loadingPosition="start"
              onClick={() => void review.applySuggestion(finding)}
            >
              {drafting ?
                t('editorialAgent.review.applying')
              : t('editorialAgent.review.apply')}
            </Button>
          )}

        {!resolved && (
          <Button
            size="small"
            variant="outlined"
            onClick={() => review.finish(finding)}
          >
            {t('editorialAgent.review.resolved')}
          </Button>
        )}

        {resolved && !applied && (
          <Button
            size="small"
            variant="outlined"
            onClick={() => review.resolve(finding, false)}
          >
            {t('editorialAgent.review.reopen')}
          </Button>
        )}

        {resolved && applied && arranged.length > 1 && (
          <Button
            size="small"
            variant="outlined"
            endIcon={<MdChevronRight />}
            onClick={() => review.stepComment(1)}
          >
            {t('editorialAgent.review.continue')}
          </Button>
        )}

        {review.canAddRules && !resolved && !applied && (
          <FindingCardAside>
            <IconButtonTooltip caption={t('editorialAgent.review.ignore')}>
              <IconButton
                size="small"
                aria-label={t('editorialAgent.review.ignore')}
                onClick={() => review.ignoreFinding(finding)}
              >
                <MdNotificationsOff />
              </IconButton>
            </IconButtonTooltip>
          </FindingCardAside>
        )}
      </FindingCardActions>
    </FindingCardWrapper>
  );
}
