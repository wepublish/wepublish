import { Badge, CircularProgress } from '@mui/material';
import { EditorHeaderButton } from '@wepublish/ui/editor';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdRateReview } from 'react-icons/md';

import {
  type EditorialAgentOverviewProps,
  EditorialAgentOverview,
} from './editorial-agent-overview';
import { EditorialAgentRuleFromFindingDrawer } from './editorial-agent-rule-drawer';
import type { EditorialAgentReview } from './use-editorial-agent-review';

export type EditorialAgentButtonProps = {
  review: EditorialAgentOverviewProps['review'] &
    Pick<
      EditorialAgentReview,
      'allowed' | 'openOverview' | 'newRule' | 'closeRule' | 'resolve'
    >;
  disabled?: boolean;
};

export function EditorialAgentButton({
  review,
  disabled,
}: EditorialAgentButtonProps) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const { allowed, open, summary, running, starting, openOverview } = review;

  if (!allowed) {
    return null;
  }

  const busy = running || starting;
  const label = t('editorialAgent.button');

  return (
    <>
      <Badge
        ref={setAnchor}
        badgeContent={summary.open}
        color={summary.tone}
        invisible={busy || !summary.open}
      >
        <EditorHeaderButton
          variant="outlined"
          icon={
            busy ?
              <CircularProgress
                size={16}
                color="inherit"
                aria-hidden
              />
            : <MdRateReview />
          }
          label={label}
          aria-label={
            busy ? `${label}, ${t('editorialAgent.review.running')}`
            : summary.open ?
              `${label}, ${t('editorialAgent.review.openCount', { count: summary.open })}`
            : label
          }
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={openOverview}
        />
      </Badge>

      <EditorialAgentOverview
        anchor={anchor}
        review={review}
      />

      <EditorialAgentRuleFromFindingDrawer review={review} />
    </>
  );
}
