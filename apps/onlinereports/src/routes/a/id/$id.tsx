import { createFileRoute } from '@tanstack/react-router';

import { articleRoute } from '../../../integration/article-route';

export const Route = createFileRoute('/a/id/$id')(articleRoute('id'));
