import { createFileRoute } from '@tanstack/react-router';
import { eventBySlugRoute } from '@wepublish/utils/website/tanstack';

/** `pages/event/[slug].tsx` */
export const Route = createFileRoute('/event/$slug')(eventBySlugRoute());
