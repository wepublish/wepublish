import { Badge, CircularProgress } from '@mui/material';
import { EditorHeaderButton } from '@wepublish/ui/editor';
import { useTranslation } from 'react-i18next';
import { MdRateReview } from 'react-icons/md';

import type { EditorialAgentReview } from './use-editorial-agent-review';

export type EditorialAgentButtonProps = {
  review: Pick<
    EditorialAgentReview,
    'allowed' | 'summary' | 'running' | 'starting' | 'openPanel'
  >;
  disabled?: boolean;
};

export function EditorialAgentButton({
  review: { allowed, summary, running, starting, openPanel },
  disabled,
}: EditorialAgentButtonProps) {
  const { t } = useTranslation();

  if (!allowed) {
    return null;
  }

  const busy = running || starting;
  const label = t('editorialAgent.button');

  return (
    <Badge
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
        onClick={openPanel}
      />
    </Badge>
  );
}
