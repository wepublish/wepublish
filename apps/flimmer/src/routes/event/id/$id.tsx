import { createFileRoute } from '@tanstack/react-router';
import { eventByIdRoute } from '@wepublish/utils/website/tanstack';

/** `pages/event/id/[id].tsx` */
export const Route = createFileRoute('/event/id/$id')(eventByIdRoute());
