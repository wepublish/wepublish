import type { McpAccess } from '@wepublish/editor/api';

export const ACCESS_SCOPES: Record<McpAccess, readonly string[]> = {
  read: ['mcp:read'],
  write: ['mcp:read', 'mcp:write'],
  dangerous: ['mcp:read', 'mcp:write', 'mcp:dangerous'],
};
