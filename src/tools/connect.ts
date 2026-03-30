import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { connectSqlite } from '../lib/connection.js';

export function registerConnect(server: McpServer): void {
  server.tool(
    'connect',
    'Connect to a SQLite database file. Provide the path to the .db or .sqlite file.',
    {
      path: z.string().describe('Path to the SQLite database file'),
    },
    async ({ path }) => {
      try {
        const info = connectSqlite(path);

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              connected: info.connected,
              dialect: info.dialect,
              tables: info.tables,
              tableCount: info.tables.length,
              version: info.version,
              path: info.path,
            }, null, 2),
          }],
        };
      } catch (err) {
        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              connected: false,
              error: err instanceof Error ? err.message : String(err),
            }),
          }],
          isError: true,
        };
      }
    }
  );
}
