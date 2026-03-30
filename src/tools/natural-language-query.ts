import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { isConnected } from '../lib/connection.js';
import { requirePro } from '../lib/license.js';
import { naturalLanguageToSql } from '../lib/ai-query.js';

export function registerNaturalLanguageQuery(server: McpServer): void {
  server.tool(
    'natural_language_query',
    'Convert a natural language question to SQL and execute it. Requires Pro license and ANTHROPIC_API_KEY or OPENAI_API_KEY.',
    {
      question: z.string().describe('Natural language question about your data'),
      tables: z.array(z.string()).optional().describe('Limit query generation to these tables'),
    },
    async ({ question, tables }) => {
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

        const result = await naturalLanguageToSql(question, tables);

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              sql: result.sql,
              explanation: result.explanation,
              results: {
                rows: result.results.rows,
                columns: result.results.columns,
                row_count: result.results.rowCount,
                execution_time_ms: result.results.executionTimeMs,
              },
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
