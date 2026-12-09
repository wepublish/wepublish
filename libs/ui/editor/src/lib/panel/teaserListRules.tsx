import { ApolloClient, CombinedGraphQLErrors } from '@apollo/client';
import {
  ArticleListDocument,
  TagDocument,
  TagType,
} from '@wepublish/editor/api';
import { useTranslation } from 'react-i18next';

import { useArticleOptions } from '../atoms/article/useArticleOptions';
import {
  RuleFieldDefinition,
  RuleValuesProps,
} from '../atoms/rules/ruleBuilder';
import {
  idCodec,
  relatedIdsCodec,
  RuleGroup,
  ruleValues,
  whereToRules,
  withLabels,
  withoutValues,
} from '../atoms/rules/rules';
import { SelectIds } from '../atoms/rules/selectIds';
import { SelectTags } from '../atoms/tag/selectTags';

const tagsCodec = relatedIdsCodec('tags');
const idsCodec = idCodec('id');

export const TEASER_RULE_CODECS = [tagsCodec, idsCodec];

export const TEASER_RULE_MAX_DEPTH = 3;

const ARTICLE_LIST_MAX_TAKE = 100;

function ArticlePicker(props: RuleValuesProps) {
  const { articleIds, labelFor, search } = useArticleOptions();

  return (
    <SelectIds
      {...props}
      options={articleIds}
      labelFor={labelFor}
      search={search}
    />
  );
}

export function useArticleRuleFields(): RuleFieldDefinition[] {
  const { t } = useTranslation();

  return [
    {
      ...tagsCodec,
      label: t('blocks.teaserList.rules.tags'),
      operatorLabels: {
        some: t('blocks.teaserList.rules.hasAnyOf'),
        none: t('blocks.teaserList.rules.hasNoneOf'),
      },
      renderValues: ({ values, labels, label, onChange }) => (
        <SelectTags
          label={label}
          tagType={TagType.Article}
          defaultTags={Object.entries(labels).map(([id, tag]) => ({
            id,
            tag,
          }))}
          selectedTags={values}
          setSelectedTags={onChange}
        />
      ),
    },
    {
      ...idsCodec,
      label: t('blocks.teaserList.rules.article'),
      operatorLabels: {
        in: t('blocks.teaserList.rules.isOneOf'),
        notIn: t('blocks.teaserList.rules.isNotOneOf'),
      },
      renderValues: props => <ArticlePicker {...props} />,
    },
  ];
}

type Found = { missing: string[]; labels: Record<string, string> };

const nothingFound: Found = { missing: [], labels: {} };

const isNotFound = (error: unknown) =>
  CombinedGraphQLErrors.is(error) &&
  error.errors.some(({ extensions }) => extensions?.['status'] === 404);

type Lookup =
  | { id: string; label: string | null | undefined }
  | { id: string; missing: boolean };

const findTags = async (
  client: ApolloClient,
  ids: string[]
): Promise<Found> => {
  const lookups = await Promise.all(
    ids.map(async (id): Promise<Lookup> => {
      try {
        const { data } = await client.query({
          query: TagDocument,
          variables: { id },
        });

        return { id, label: data?.tag.tag };
      } catch (error) {
        return { id, missing: isNotFound(error) };
      }
    })
  );

  return {
    missing: lookups.flatMap(lookup =>
      'missing' in lookup && lookup.missing ? [lookup.id] : []
    ),
    labels: Object.fromEntries(
      lookups.flatMap(lookup =>
        'label' in lookup && lookup.label ? [[lookup.id, lookup.label]] : []
      )
    ),
  };
};

const findArticles = async (
  client: ApolloClient,
  ids: string[]
): Promise<Found> => {
  if (!ids.length) {
    return nothingFound;
  }

  const chunks = Array.from(
    { length: Math.ceil(ids.length / ARTICLE_LIST_MAX_TAKE) },
    (_, index) =>
      ids.slice(
        index * ARTICLE_LIST_MAX_TAKE,
        (index + 1) * ARTICLE_LIST_MAX_TAKE
      )
  );

  try {
    const results = await Promise.all(
      chunks.map(chunk =>
        client.query({
          query: ArticleListDocument,
          variables: {
            filter: { ids: chunk, includeHidden: true },
            take: chunk.length,
          },
        })
      )
    );
    const articles = results.flatMap(({ data }) => data?.articles.nodes ?? []);

    return {
      missing: ids.filter(id => !articles.some(article => article.id === id)),
      labels: Object.fromEntries(
        articles.flatMap(article =>
          article.latest?.title ? [[article.id, article.latest.title]] : []
        )
      ),
    };
  } catch {
    return nothingFound;
  }
};

export const loadArticleRules = async (
  client: ApolloClient,
  where: unknown
): Promise<RuleGroup> => {
  const rules = whereToRules(where, TEASER_RULE_CODECS);
  const { tags = [], id = [] } = ruleValues(rules);

  const [foundTags, foundArticles] = await Promise.all([
    findTags(client, tags),
    findArticles(client, id),
  ]);

  return withLabels(
    withoutValues(rules, {
      tags: foundTags.missing,
      id: foundArticles.missing,
    }),
    { tags: foundTags.labels, id: foundArticles.labels }
  );
};
