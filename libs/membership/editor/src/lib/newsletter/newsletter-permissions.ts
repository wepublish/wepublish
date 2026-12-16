import {
  CanCreateNewsletterList,
  CanDeleteNewsletterList,
  CanGetNewsletterLists,
  CanGetNewsletterSubscribers,
  CanUpdateNewsletterSubscribers,
} from '@wepublish/permissions';

export const readListPermissions = [CanGetNewsletterLists.id];
export const createListPermissions = [CanCreateNewsletterList.id];
export const deleteListPermissions = [CanDeleteNewsletterList.id];
export const readSubscriberPermissions = [CanGetNewsletterSubscribers.id];
export const updateSubscriberPermissions = [CanUpdateNewsletterSubscribers.id];
