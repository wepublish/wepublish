import { createFileRoute } from '@tanstack/react-router';
import { pastGiftCodesRoute } from '@wepublish/utils/website/tanstack';

/** `pages/profile/gift-codes.tsx` */
export const Route = createFileRoute('/profile/gift-codes')(
  pastGiftCodesRoute()
);
