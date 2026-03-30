import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { isConnected } from '../lib/connection.js';
import { requirePro } from '../lib/license.js';
import { optimizeQuery } from '../lib/query-optimizer.js';

export function registerOptimizeQuery(server: McpServer): void {
  server.tool(
    'optimize_query',
    'Analyze a SQL query for performance issues. Shows EXPLAIN plan, suggests indexes, and estimates improvement. Requires Pro license.',
    {
      sql: z.string().describe('SQL query to analyze'),
    },
    async ({ sql }) => {
      try {
        await requirePro();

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

        const result = optimizeQuery(sql);

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              explain_plan: result.explainPlan,
              suggestions: result.suggestions.map(s => ({
                type: s.type,
                description: s.description,
                ...(s.sql ? { suggested_sql: s.sql } : {}),
              })),
              estimated_improvement: result.estimatedImprovement,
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
