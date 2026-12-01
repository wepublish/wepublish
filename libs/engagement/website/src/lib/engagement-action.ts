import {
  EngagementActionType,
  FullEngagementActionFragment,
} from '@wepublish/website/api';
import { TFunction } from 'i18next';

export type EngagementPages = {
  login: string;
  signup: string;
  membership: string;
};

/** Where an action leads: login, signup and membership go to the medium's own pages. */
export const actionHref = (
  { type, url }: Pick<FullEngagementActionFragment, 'type' | 'url'>,
  pages: EngagementPages
) => {
  switch (type) {
    case EngagementActionType.Login:
      return pages.login;
    case EngagementActionType.Register:
      return pages.signup;
    case EngagementActionType.Membership:
      return url || pages.membership;
    default:
      return url;
  }
};

/** An empty label shows the website's default for the type. */
export const actionLabel = (
  { type, label }: Pick<FullEngagementActionFragment, 'type' | 'label'>,
  t: TFunction
) => label || t(`engagement.action.${type}`);

/** Actions that lead to a login keep the article to come back to. */
export const returnsToArticle = ({
  type,
}: Pick<FullEngagementActionFragment, 'type'>) =>
  type !== EngagementActionType.Url && type !== EngagementActionType.Newsletter;
