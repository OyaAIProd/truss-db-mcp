import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { describeTable, isConnected } from '../lib/connection.js';

export function registerDescribeTable(server: McpServer): void {
  server.tool(
    'describe_table',
    'Get detailed schema for a table: columns, types, indexes, foreign keys, and CREATE statement.',
    {
      table: z.string().describe('Name of the table to describe'),
    },
    async ({ table }) => {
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

        const schema = describeTable(table);

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              name: schema.name,
              row_count: schema.rowCount,
              columns: schema.columns.map(c => ({
                name: c.name,
                type: c.type,
                nullable: c.nullable,
                default_value: c.defaultValue,
                primary_key: c.primaryKey,
              })),
              indexes: schema.indexes.map(i => ({
                name: i.name,
                columns: i.columns,
                unique: i.unique,
              })),
              foreign_keys: schema.foreignKeys.map(fk => ({
                column: fk.column,
                references: `${fk.referencedTable}(${fk.referencedColumn})`,
              })),
              create_sql: schema.createSql,
            }, null, 2),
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
