import styled from '@emotion/styled';
import {
  type BlockAnnotation,
  BlockAnnotationsContext,
  BlockTextHighlight,
} from '@wepublish/ui/editor';
import { type ReactNode, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { type FindingCardReview, FindingCard } from './finding-card';
import type { EditorialAgentReview } from './use-editorial-agent-review';

export const BlockFindingList = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1.5)};
`;

const noAnnotations: ReadonlyMap<string, BlockAnnotation> = new Map();

export type EditorialAgentAnnotationsProps = {
  review: FindingCardReview &
    Pick<EditorialAgentReview, 'blocks' | 'highlight'>;
  children: ReactNode;
};

export function EditorialAgentAnnotations({
  review,
  children,
}: EditorialAgentAnnotationsProps) {
  const { t } = useTranslation();
  const { blocks, highlight } = review;

  const annotations = useMemo(() => {
    if (!blocks.size) {
      return noAnnotations;
    }

    return new Map(
      [...blocks].map(([blockKey, { tone, open, findings }]) => [
        blockKey,
        {
          tone,
          count: open,
          label: t('editorialAgent.review.blockLabel', { count: open }),
          content: (
            <BlockFindingList>
              {findings.map(({ subAgent, finding }) => (
                <FindingCard
                  key={finding.id}
                  finding={finding}
                  subAgent={subAgent}
                  review={review}
                />
              ))}
            </BlockFindingList>
          ),
        } satisfies BlockAnnotation,
      ])
    );
  }, [blocks, review, t]);

  return (
    <BlockAnnotationsContext.Provider value={annotations}>
      <BlockTextHighlight target={highlight}>{children}</BlockTextHighlight>
    </BlockAnnotationsContext.Provider>
  );
}
