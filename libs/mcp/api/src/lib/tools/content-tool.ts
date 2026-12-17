import type { JsonSchemaType } from '@modelcontextprotocol/server';
import { Permission } from '@wepublish/permissions/api';
import { GraphqlExecutor } from '../graphql/graphql-executor';
import { Urls } from './links';

type Asked<Data> = {
  data: Data;
  errors: Awaited<ReturnType<GraphqlExecutor['ask']>>['errors'];
};

type Ask = <Data>(
  document: string,
  variables?: Record<string, unknown>
) => Promise<Asked<Data>>;

export type ToolContext = Urls & {
  ask: Ask;
  change: Ask;
  can: (permission: Pick<Permission, 'id'>) => boolean;
  mayWrite: boolean;
  now: Date;
  timeZone: string;
  maxBytes: number;
};

export type ContentTool<Input, Output extends object> = {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchemaType;
  outputSchema: JsonSchemaType;
  documents: string[];
  whenCut?: string;
  run: (input: Input, context: ToolContext) => Promise<Output>;
};

export const withoutEmpty = <T extends Record<string, unknown>>(fields: T) =>
  Object.fromEntries(
    Object.entries(fields).filter(
      ([, value]) =>
        value != null &&
        value !== false &&
        !(typeof value === 'string' && !value.trim())
    )
  ) as {
    [Key in keyof T]: Exclude<T[Key], null | undefined | false>;
  };
