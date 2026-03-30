import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { executeReadOnlyQuery, executeQuery, isConnected, isWriteQuery } from '../lib/connection.js';
import { getLicenseStatus } from '../lib/license.js';

export function registerQuery(server: McpServer): void {
  server.tool(
    'query',
    'Execute a SQL query. Free tier: SELECT only. Pro tier: full read/write with confirmation flag.',
    {
      sql: z.string().describe('SQL query to execute'),
      params: z.array(z.unknown()).optional().describe('Query parameters for prepared statement'),
      confirm_write: z.boolean().optional().describe('Set to true to confirm write operations (Pro tier only)'),
    },
    async ({ sql, params, confirm_write }) => {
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

        const license = await getLicenseStatus();
        const isWrite = isWriteQuery(sql);

        // Free tier: read-only only
        if (license.tier === 'free') {
          const result = executeReadOnlyQuery(sql, params ?? []);
          return {
            content: [{
              type: 'text' as const,
              text: JSON.stringify({
                rows: result.rows,
                columns: result.columns,
                row_count: result.rowCount,
                execution_time_ms: result.executionTimeMs,
              }, null, 2),
            }],
          };
        }

        // Pro tier: write operations require confirmation
        if (isWrite && !confirm_write) {
          return {
            content: [{
              type: 'text' as const,
              text: JSON.stringify({
                warning: 'This is a write operation. Set confirm_write: true to execute.',
                sql: sql,
                operation_type: sql.trim().split(/\s+/)[0].toUpperCase(),
              }, null, 2),
            }],
          };
        }

        const result = executeQuery(sql, params ?? []);

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              rows: result.rows,
              columns: result.columns,
              row_count: result.rowCount,
              execution_time_ms: result.executionTimeMs,
              ...(isWrite ? { write_operation: true } : {}),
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
