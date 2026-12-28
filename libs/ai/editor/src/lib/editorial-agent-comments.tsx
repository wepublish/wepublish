import { BlockComments } from '@wepublish/ui/editor';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { type FindingCardReview, FindingCard } from './finding-card';
import type { EditorialAgentReview } from './use-editorial-agent-review';

export type EditorialAgentCommentsProps = {
  review: FindingCardReview &
    Pick<EditorialAgentReview, 'comments' | 'arrange' | 'openComment'>;
  children: ReactNode;
};

export function EditorialAgentComments({
  review,
  children,
}: EditorialAgentCommentsProps) {
  const { t } = useTranslation();
  const { comments, active, arrange, openComment, closeComment } = review;

  return (
    <BlockComments
      comments={comments}
      activeId={active?.finding.id}
      label={({ length }) =>
        t('editorialAgent.review.commentLabel', { count: length })
      }
      cardLabel={t('editorialAgent.review.comment')}
      card={
        active && (
          <FindingCard
            entry={active}
            review={review}
          />
        )
      }
      onOpen={openComment}
      onClose={closeComment}
      onArrange={arrange}
    >
      {children}
    </BlockComments>
  );
}
