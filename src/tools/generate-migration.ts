import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { requirePro } from '../lib/license.js';
import { generateMigrationSql } from '../lib/ai-query.js';

export function registerGenerateMigration(server: McpServer): void {
  server.tool(
    'generate_migration',
    'Generate SQL migration (up + down) from a natural language description. Requires Pro license and AI API key.',
    {
      description: z.string().describe('Description of the database change (e.g. "add email column to users table")'),
      dialect: z.enum(['sqlite', 'postgresql', 'mysql']).optional().describe('SQL dialect (default: sqlite)'),
    },
    async ({ description, dialect }) => {
      try {
        await requirePro();

        const result = await generateMigrationSql(description, dialect ?? 'sqlite');

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              up_sql: result.upSql,
              down_sql: result.downSql,
              dialect: dialect ?? 'sqlite',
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
