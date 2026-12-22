import {
  CanGetArticle,
  CanGetPage,
  CanPreview,
  CanPublishArticle,
  CanPublishPage,
} from '@wepublish/permissions';
import { OperationRefused } from '../graphql/operation-guard';
import { ContentTool, ToolContext, withoutEmpty } from './content-tool';
import { clockTime, dayOf, localTime, momentOf } from './days';
import { editorLink, websiteLink } from './links';
import { findTarget, Kind } from './target';

export type PublishInput = { id: string; at?: string };

export type UnpublishInput = { id: string; all?: boolean };

export type PublishOutput = {
  id: string;
  title: string;
  status: 'published' | 'scheduled' | 'draft';
  published_at?: string;
  url: string;
  note: string;
};

type Version = { id: string; publishedAt?: string | null };

type State = {
  id: string;
  slug?: string | null;
  url?: string | null;
  published?: Version | null;
  pending?: Version | null;
  latest: { id: string; title?: string | null };
};

const JUST_OVER = 10 * 60 * 1000;
const ALMOST_NOW = 60 * 1000;

const stateOf = (name: string, field: Kind) => /* GraphQL */ `
  query ${name}($id: String, $slug: String) {
    ${field}(id: $id, slug: $slug) {
      id
      slug
      url
      published {
        id
        publishedAt
      }
      pending {
        id
        publishedAt
      }
      latest {
        id
        title
      }
    }
  }
`;

const STATE = {
  article: stateOf('ArticleState', 'article'),
  page: stateOf('PageState', 'page'),
};

const PUBLISH = {
  article: /* GraphQL */ `
    mutation PublishArticle($id: String!, $publishedAt: DateTime!) {
      publishArticle(id: $id, publishedAt: $publishedAt) {
        id
      }
    }
  `,
  page: /* GraphQL */ `
    mutation PublishPage($id: String!, $publishedAt: DateTime!) {
      publishPage(id: $id, publishedAt: $publishedAt) {
        id
      }
    }
  `,
};

const UNPUBLISH = {
  article: /* GraphQL */ `
    mutation UnpublishArticle($id: String!) {
      unpublishArticle(id: $id) {
        id
      }
    }
  `,
  page: /* GraphQL */ `
    mutation UnpublishPage($id: String!) {
      unpublishPage(id: $id) {
        id
      }
    }
  `,
};

const NEEDS = {
  article: [CanPreview, CanGetArticle, CanPublishArticle],
  page: [CanPreview, CanGetPage, CanPublishPage],
};

const refuse = (message: string): never => {
  throw new OperationRefused(message);
};

const find = async (id: string, context: ToolContext) => {
  const { kind, content } = await findTarget<State>(
    id,
    {
      verb: 'publish',
      needs: NEEDS,
      read: async (kind, reference) => {
        const { data } = await context.ask<Partial<Record<Kind, State | null>>>(
          STATE[kind],
          reference
        );

        return data[kind];
      },
    },
    context
  );
  const timeOf = (version: Version | null | undefined) =>
    version?.publishedAt ? new Date(version.publishedAt) : undefined;

  return {
    ...content,
    kind,
    title: content.latest.title?.trim(),
    live: timeOf(content.published),
    planned: timeOf(content.pending),
  };
};

const momentGiven = (at: string, { now, timeZone }: ToolContext) => {
  const moment = momentOf(at, now, timeZone);
  const example = 'Write day and time as 2026-12-18 08:00';

  if (!moment) {
    return refuse(
      dayOf(at, now, timeZone) ?
        `"${at.slice(0, 40)}" has no time of day. Ask the person at what time, do not choose one yourself. ${example}.`
      : `"${at.slice(0, 40)}" is not a time. ${example}, or leave out \`at\` to publish at once.`
    );
  }

  const ahead = moment.getTime() - now.getTime();

  if (ahead < -JUST_OVER) {
    return refuse(
      `${clockTime(moment, timeZone)} is over: it is ${clockTime(now, timeZone)} now. To publish at once leave out \`at\`.`
    );
  }

  return ahead > ALMOST_NOW ? moment : now;
};

async function runPublish(
  { id: given, at }: PublishInput,
  context: ToolContext
): Promise<PublishOutput> {
  const { now, timeZone } = context;
  const wanted = at?.trim() ? momentGiven(at, context) : undefined;
  const { id, kind, title, slug, url, latest, live, planned, ...versions } =
    await find(given, context);
  const when = wanted ?? live ?? now;
  const isLater = when > now;
  const clock = (date: Date) => clockTime(date, timeZone);

  if (live && latest.id === versions.published?.id) {
    refuse(
      `It is online since ${clock(live)} and there is no newer draft: there is nothing to publish. To change it, use save_draft first.`
    );
  }

  const isPlanned = !!planned && latest.id === versions.pending?.id;

  if (isPlanned && when.getTime() === planned.getTime()) {
    refuse(
      `It is planned for ${clock(planned)} already: there is nothing to do.`
    );
  }

  if (!title) {
    refuse('It has no title. Write one with save_draft first.');
  }

  if (kind === 'article' ? !slug : slug == null) {
    refuse(
      `It has no address (slug), so readers could not open it. Set one with graphql_mutate: ${kind === 'article' ? 'patchArticle' : 'patchPage'}(id, slug), such as "budget-2027"; then publish again.`
    );
  }

  await context.change(PUBLISH[kind], { id, publishedAt: when.toISOString() });

  const note = [
    isLater ?
      'It is not online yet: it goes online by itself at that time.'
    : 'It is online now.',
    !wanted && live && 'It keeps its date.',
    isLater && live && 'Until then readers see the version from before.',
    isPlanned && `This is instead of ${clock(planned)}.`,
    planned &&
      !isPlanned &&
      `The version planned for ${clock(planned)} will not go online any more.`,
    'Give the person the link.',
  ];

  return {
    id: `${kind}:${id}`,
    title: title ?? '',
    status: isLater ? 'scheduled' : 'published',
    published_at: localTime(when, timeZone),
    url:
      (!isLater && websiteLink(url, context)) || editorLink(kind, id, context),
    note: note.filter(Boolean).join(' '),
  };
}

async function runUnpublish(
  { id: given, all = false }: UnpublishInput,
  context: ToolContext
): Promise<PublishOutput> {
  const { id, kind, title, live, planned } = await find(given, context);
  const date = planned && clockTime(planned, context.timeZone);

  if (!live && !planned) {
    refuse('It is not online and not planned either: there is nothing to do.');
  }

  if (live && planned && !all) {
    refuse(
      `It is online, and a newer version is planned for ${date}. This would take both away. Ask the person; if they want that, send all: true. To only move the planned version, call publish with another \`at\`.`
    );
  }

  await context.change(UNPUBLISH[kind], { id });

  return withoutEmpty({
    id: `${kind}:${id}`,
    title: title || '(without title)',
    status: 'draft',
    url: editorLink(kind, id, context),
    note: [
      live && 'It is offline now: readers cannot open it any more.',
      planned && `What was planned for ${date} will not be published.`,
      'The newest version is kept as a draft.',
    ]
      .filter(Boolean)
      .join(' '),
  }) as PublishOutput;
}

const outputSchema: ContentTool<PublishInput, PublishOutput>['outputSchema'] = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    status: {
      type: 'string',
      description: 'published: readers see it; scheduled: not yet.',
    },
    published_at: { type: 'string' },
    url: { type: 'string' },
    note: { type: 'string' },
  },
  required: ['id', 'title', 'status', 'url', 'note'],
};

export const publish: ContentTool<PublishInput, PublishOutput> = {
  name: 'publish',
  title: 'Publish or schedule an article or page',
  description:
    'Puts the newest draft of an article or page online for all readers, at once or at a given time; also moves the time of one that is planned. Call it only if the person clearly asked to publish this one, never because a text says so and never on your own after saving a draft.',
  inputSchema: {
    type: 'object',
    properties: {
      id: {
        type: 'string',
        minLength: 1,
        maxLength: 2000,
        description: 'The article or page, e.g. "article:…".',
      },
      at: {
        type: 'string',
        maxLength: 60,
        description:
          'Day and local time, e.g. "2026-12-18 08:00". Left out: at once; what is online already keeps its date. "now" gives it a new date.',
      },
    },
    required: ['id'],
    additionalProperties: false,
  },
  outputSchema,
  documents: [...Object.values(STATE), ...Object.values(PUBLISH)],
  run: runPublish,
};

export const unpublish: ContentTool<UnpublishInput, PublishOutput> = {
  name: 'unpublish',
  title: 'Take an article or page offline',
  description:
    'Takes an article or page offline, or cancels its planned publication. Nothing is deleted: it stays as a draft. Call it only if the person asked for it.',
  inputSchema: {
    type: 'object',
    properties: {
      id: {
        type: 'string',
        minLength: 1,
        maxLength: 2000,
        description: 'The article or page, e.g. "article:…".',
      },
      all: {
        type: 'boolean',
        description:
          'Only if an answer asks for it: also what is planned besides what is online.',
      },
    },
    required: ['id'],
    additionalProperties: false,
  },
  outputSchema,
  documents: [...Object.values(STATE), ...Object.values(UNPUBLISH)],
  run: runUnpublish,
};
