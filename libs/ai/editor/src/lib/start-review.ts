import { useMutation } from '@apollo/client/react';
import {
  LatestEditorialAgentRunDocument,
  StartEditorialAgentRunDocument,
} from '@wepublish/editor/api';
import { humanizeError } from '@wepublish/ui/editor';
import type { TFunction } from 'i18next';

const NO_PROVIDER =
  /No AI integration is configured|missing its API key or model/;
const NO_TEXT = /has no text to review/;

/** Starts a review; the article shows it as its latest one right away. */
export function useStartReview() {
  const [startRun] = useMutation(StartEditorialAgentRunDocument);

  return (articleId: string) =>
    startRun({
      variables: { articleId },
      update: (cache, { data }) => {
        if (data) {
          cache.writeQuery({
            query: LatestEditorialAgentRunDocument,
            variables: { articleId },
            data: {
              __typename: 'Query',
              latestEditorialAgentRun: data.startEditorialAgentRun,
            },
          });
        }
      },
    });
}

/** What the AI could not do, in words that say what to do about it. */
export function reviewErrorText(error: unknown, t: TFunction): string {
  const message = humanizeError(error);

  return (
    NO_PROVIDER.test(message) ? t('editorialAgent.review.noProvider')
    : NO_TEXT.test(message) ? t('editorialAgent.review.noText')
    : message
  );
}
