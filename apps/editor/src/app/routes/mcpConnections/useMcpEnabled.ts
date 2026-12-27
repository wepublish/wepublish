import { useQuery } from '@apollo/client/react';
import { McpEnabledDocument } from '@wepublish/editor/api';

export const useMcpEnabled = () =>
  useQuery(McpEnabledDocument).data?.mcpEnabled ?? false;
