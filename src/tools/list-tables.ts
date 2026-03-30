import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { listTables, isConnected } from '../lib/connection.js';

export function registerListTables(server: McpServer): void {
  server.tool(
    'list_tables',
    'List all tables in the connected database with row counts and column info.',
    {},
    async () => {
      try {
        if (!isConnected()) {
          return {
            content: [{
              type: 'text' as const,
              text: JSON.stringify({
                error: 'No database connected. Use the connect tool first.',
              }),
            }],
            isError: true,
          };
        }

        const tables = listTables();

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify(tables.map(t => ({
              name: t.name,
              columns: t.columns.map(c => ({
                name: c.name,
                type: c.type,
                nullable: c.nullable,
              })),
              row_count: t.rowCount,
            })), null, 2),
          }],
        };
      } catch (err) {
        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              error: err instanceof Error ? err.message : String(err),
            }),
          }],
          isError: true,
        };
      }
    }
  );
}
