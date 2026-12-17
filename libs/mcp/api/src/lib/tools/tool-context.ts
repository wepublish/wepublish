import { siteTimeZone } from '@wepublish/block-content/api';
import { hasPermission, permissionsOf } from '@wepublish/permissions/api';
import { GraphqlExecutor, OperationRequest } from '../graphql/graphql-executor';
import { MCP_WRITE_SCOPE, McpConfig } from '../mcp.config';
import { OperationRefused } from '../graphql/operation-guard';
import { VerifiedToken } from '../oauth/mcp-oauth.service';
import { ToolContext } from './content-tool';

const NOT_THERE = /not found|^Cannot return null for non-nullable/i;

export const personContext = (
  { editorURL, websiteURL }: McpConfig,
  { session }: Pick<VerifiedToken, 'session'>
): Omit<ToolContext, 'ask' | 'change' | 'mayWrite'> => ({
  can: permission =>
    hasPermission(
      { description: '', deprecated: false, ...permission },
      permissionsOf(session)
    ),
  editorURL,
  websiteURL,
  now: new Date(),
  timeZone: siteTimeZone(),
});

export const toolContext = ({
  executor,
  config,
  caller,
  onMutation,
}: {
  executor: GraphqlExecutor;
  config: McpConfig;
  caller: VerifiedToken;
  onMutation: OperationRequest['onMutation'];
}): ToolContext => {
  const { session, scopes, personalData } = caller;
  const asking =
    (kind: 'query' | 'mutation') =>
    async <Data>(source: string, variables: Record<string, unknown> = {}) => {
      const { data, errors } = await executor.ask<Data>({
        kind,
        source,
        variables,
        session,
        scopes,
        personalData,
        ...(kind === 'mutation' && { onMutation }),
      });
      const [first] = errors;

      if (
        first &&
        (kind === 'mutation' || (!data && !NOT_THERE.test(first.message)))
      ) {
        throw new OperationRefused(first.message);
      }

      return { data: data ?? ({} as Data), errors };
    };

  return {
    ...personContext(config, caller),
    ask: asking('query'),
    change: asking('mutation'),
    mayWrite: scopes.includes(MCP_WRITE_SCOPE),
  };
};
