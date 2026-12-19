import { createFileRoute } from '@tanstack/react-router';
import { pastGiftCodesRoute } from '@wepublish/utils/website/tanstack';

export const Route = createFileRoute('/profile/gift-codes')(
  pastGiftCodesRoute()
);
