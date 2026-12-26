import styled from '@emotion/styled';
import {
  Alert,
  Button,
  Checkbox,
  Chip,
  FormControlLabel,
  Link,
} from '@mui/material';
import type { EditorialAgentFindingFragment } from '@wepublish/editor/api';
import { type MouseEvent, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MdAutoFixHigh,
  MdCheck,
  MdMyLocation,
  MdNotificationsOff,
  MdUndo,
} from 'react-icons/md';

import { type AppliedEdit, blockKeyOf, toneOf } from './review';
import type { EditorialAgentReview } from './use-editorial-agent-review';

export const FindingCardWrapper = styled.article`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1)};
  padding: ${({ theme }) => theme.spacing(1.5, 2)};
  border: 1px solid ${({ theme }) => theme.vars.palette.divider};
  border-left: 3px solid ${({ theme }) => theme.vars.palette.info.main};
  border-radius: ${({ theme }) => theme.shape.borderRadius}px;
  background-color: ${({ theme }) => theme.vars.palette.background.paper};

  &[data-tone='warning'] {
    border-left-color: ${({ theme }) => theme.vars.palette.warning.main};
  }

  &[data-tone='error'] {
    border-left-color: ${({ theme }) => theme.vars.palette.error.main};
  }

  &[data-resolved] {
    opacity: 0.6;
  }

  &[data-showable] {
    cursor: pointer;
  }

  &[data-showable]:hover {
    background-color: ${({ theme }) => theme.vars.palette.action.hover};
  }

  &[aria-current='true'] {
    border-color: ${({ theme }) => theme.vars.palette.info.main};
    background-color: rgba(
      ${({ theme }) => theme.vars.palette.info.mainChannel} / 0.08
    );
  }

  &[aria-current='true'][data-tone='warning'] {
    border-color: ${({ theme }) => theme.vars.palette.warning.main};
    background-color: rgba(
      ${({ theme }) => theme.vars.palette.warning.mainChannel} / 0.08
    );
  }

  &[aria-current='true'][data-tone='error'] {
    border-color: ${({ theme }) => theme.vars.palette.error.main};
    background-color: rgba(
      ${({ theme }) => theme.vars.palette.error.mainChannel} / 0.08
    );
  }
`;

export const FindingCardMeta = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(1)};
  font-size: 0.75rem;
  color: ${({ theme }) => theme.vars.palette.text.secondary};
`;

export const FindingCardShow = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(0.5)};
  margin-left: auto;
  font-size: inherit;
` as typeof Link;

export const FindingCardQuote = styled.blockquote`
  margin: 0;
  padding-left: ${({ theme }) => theme.spacing(1.5)};
  border-left: 2px solid ${({ theme }) => theme.vars.palette.divider};
  font-style: italic;
  color: ${({ theme }) => theme.vars.palette.text.secondary};
  overflow-wrap: anywhere;
`;

export const FindingCardMessage = styled.p`
  margin: 0;
  overflow-wrap: anywhere;
`;

export const FindingCardSuggestion = styled.p`
  margin: 0;
  overflow-wrap: anywhere;

  strong {
    font-weight: 600;
  }
`;

export const FindingCardReplacement = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing(1, 2)};
  padding: ${({ theme }) => theme.spacing(1, 1.5)};
  border-radius: calc(${({ theme }) => theme.shape.borderRadius}px * 0.75);
  background-color: rgba(
    ${({ theme }) => theme.vars.palette.success.mainChannel} / 0.1
  );
`;

export const FindingCardReplacementText = styled.p`
  flex: 1 1 12rem;
  margin: 0;
  overflow-wrap: anywhere;

  strong {
    display: block;
    font-size: 0.75rem;
    font-weight: 600;
    color: ${({ theme }) => theme.vars.palette.text.secondary};
  }
`;

export const FindingCardFooter = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing(1)};
`;

export const FindingCardApply = styled(Button)`
  justify-self: start;
` as typeof Button;

export const FindingCardChange = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1)};
  padding: ${({ theme }) => theme.spacing(1, 1.5)};
  border-radius: calc(${({ theme }) => theme.shape.borderRadius}px * 0.75);
  background-color: rgba(
    ${({ theme }) => theme.vars.palette.success.mainChannel} / 0.1
  );
  overflow-wrap: anywhere;

  p {
    margin: 0;
  }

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
  | 'anchors'
  | 'activeFindingId'
  | 'canAccept'
  | 'canAddRules'
  | 'resolve'
  | 'showFinding'
  | 'acceptSuggestion'
  | 'changes'
  | 'applySuggestion'
  | 'ignoreFinding'
>;

export type FindingCardProps = {
  finding: EditorialAgentFindingFragment;
  review: FindingCardReview;
  subAgent?: string;
};

const INTERACTIVE = 'a, button, input, label, textarea, select';

const sameWording = (left: string | null, right: string | null) =>
  !!left && !!right && left.trim() === right.trim();

export function FindingCard({ finding, review, subAgent }: FindingCardProps) {
  const { t } = useTranslation();
  const cardRef = useRef<HTMLElement>(null);
  const tone = toneOf(finding.severity);
  const resolved = !!finding.resolvedAt;
  const active = review.activeFindingId === finding.id;
  const blockKey = blockKeyOf(finding, review.anchors);
  const showable = !!finding.quote || blockKey !== undefined;
  const change = review.changes.get(finding.id);
  const applicable =
    review.canAccept &&
    !resolved &&
    !!finding.suggestion &&
    !finding.replacement &&
    change?.status !== 'applied';
  const whole = finding.blockIndex === null || finding.blockIndex === undefined;

  useEffect(() => {
    const card = cardRef.current;

    if (active && card && typeof card.scrollIntoView === 'function') {
      card.scrollIntoView({ block: 'nearest' });
    }
  }, [active]);

  const showFromCard = (event: MouseEvent<HTMLElement>) => {
    if (event.target instanceof Element && !event.target.closest(INTERACTIVE)) {
      review.showFinding(finding);
    }
  };

  return (
    <FindingCardWrapper
      ref={cardRef}
      data-tone={tone}
      data-resolved={resolved ? '' : undefined}
      data-showable={showable ? '' : undefined}
      aria-current={active ? 'true' : undefined}
      onClick={showable ? showFromCard : undefined}
    >
      <FindingCardMeta>
        <Chip
          size="small"
          color={tone}
          label={t(`editorialAgent.severity.${tone}`)}
        />

        <Chip
          size="small"
          variant="outlined"
          label={t('editorialAgent.review.relevance', {
            relevance: finding.relevance,
          })}
        />

        {subAgent && <span>{subAgent}</span>}

        {whole ?
          <span>{t('editorialAgent.review.wholeText')}</span>
        : blockKey !== undefined && (
            <span>
              {t('editorialAgent.review.block', {
                number: (finding.blockIndex ?? 0) + 1,
              })}
            </span>
          )
        }

        {showable && (
          <FindingCardShow
            component="button"
            type="button"
            underline="hover"
            onClick={() => review.showFinding(finding)}
          >
            <MdMyLocation aria-hidden />
            {t('editorialAgent.review.showInText')}
          </FindingCardShow>
        )}
      </FindingCardMeta>

      {finding.quote && <FindingCardQuote>{finding.quote}</FindingCardQuote>}

      <FindingCardMessage data-finding-message>
        {finding.message}
      </FindingCardMessage>

      {finding.suggestion &&
        !sameWording(finding.suggestion, finding.replacement) && (
          <FindingCardSuggestion>
            <strong>{t('editorialAgent.review.suggestion')}</strong>{' '}
            <span>{finding.suggestion}</span>
          </FindingCardSuggestion>
        )}

      {finding.replacement && (
        <FindingCardReplacement>
          <FindingCardReplacementText>
            <strong>{t('editorialAgent.review.replaceWith')}</strong>
            <span>{finding.replacement}</span>
          </FindingCardReplacementText>

          {review.canAccept && !resolved && (
            <Button
              size="small"
              variant="contained"
              color="success"
              startIcon={<MdCheck />}
              onClick={() => review.acceptSuggestion(finding)}
            >
              {t('editorialAgent.review.accept')}
            </Button>
          )}
        </FindingCardReplacement>
      )}

      {applicable && (
        <FindingCardApply
          size="small"
          variant="contained"
          startIcon={<MdAutoFixHigh />}
          loading={change?.status === 'drafting'}
          loadingPosition="start"
          onClick={() => void review.applySuggestion(finding)}
        >
          {change?.status === 'drafting' ?
            t('editorialAgent.review.applying')
          : t('editorialAgent.review.apply')}
        </FindingCardApply>
      )}

      {change?.status === 'applied' && (
        <FindingCardChange>
          <strong>{t('editorialAgent.review.appliedChanges')}</strong>

          <EditList edits={change.edits} />

          {change.note && (
            <p>
              <strong>{t('editorialAgent.review.stillOpen')}</strong>{' '}
              <span>{change.note}</span>
            </p>
          )}

          <FindingCardApply
            size="small"
            variant="text"
            color="inherit"
            startIcon={<MdUndo />}
            onClick={change.undo}
          >
            {t('editorialAgent.review.undo')}
          </FindingCardApply>
        </FindingCardChange>
      )}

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

      <FindingCardFooter>
        <FormControlLabel
          control={
            <Checkbox
              size="small"
              checked={resolved}
              onChange={event => review.resolve(finding, event.target.checked)}
            />
          }
          label={t('editorialAgent.review.resolved')}
        />

        {review.canAddRules && (
          <Button
            size="small"
            variant="text"
            color="inherit"
            startIcon={<MdNotificationsOff />}
            onClick={() => review.ignoreFinding(finding)}
          >
            {t('editorialAgent.review.ignore')}
          </Button>
        )}
      </FindingCardFooter>
    </FindingCardWrapper>
  );
}
