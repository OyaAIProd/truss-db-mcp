#!/usr/bin/env node

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

// Tool registrations
import { registerConnect } from './tools/connect.js';
import { registerListTables } from './tools/list-tables.js';
import { registerDescribeTable } from './tools/describe-table.js';
import { registerQuery } from './tools/query.js';
import { registerNaturalLanguageQuery } from './tools/natural-language-query.js';
import { registerOptimizeQuery } from './tools/optimize-query.js';
import { registerGenerateMigration } from './tools/generate-migration.js';
import { registerExportData } from './tools/export-data.js';

// Lib
import { closeConnection } from './lib/connection.js';
import { getLicenseStatus } from './lib/license.js';

const server = new McpServer({
  name: 'truss-db-mcp',
  version: '1.0.0',
});

// ── Status Tool ─────────────────────────────────────────────────────

server.tool(
  'db_status',
  'Check database connection status and license tier.',
  {},
  async () => {
    const license = await getLicenseStatus();

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({
          license: {
            tier: license.tier,
            valid: license.valid,
            expires_at: license.expiresAt,
          },
          ...(license.tier === 'free' ? {
            upgrade_info: {
              url: 'https://truss.dev/pricing',
              price: '$25/mo',
              pro_features: [
                'Natural language to SQL (AI-powered)',
                'Query optimization & EXPLAIN analysis',
                'Migration generation',
                'CSV/JSON data export',
                'Write operations (INSERT/UPDATE/DELETE)',
                'PostgreSQL & MySQL support',
              ],
            },
          } : {}),
        }, null, 2),
      }],
    };
  }
);

// ── Free Tier Tools ─────────────────────────────────────────────────

registerConnect(server);
registerListTables(server);
registerDescribeTable(server);
registerQuery(server);

// ── Pro Tier Tools ──────────────────────────────────────────────────

registerNaturalLanguageQuery(server);
registerOptimizeQuery(server);
registerGenerateMigration(server);
registerExportData(server);

// ── Start Server ────────────────────────────────────────────────────

async function main(): Promise<void> {
  const transport = new StdioServerTransport();

  // Clean shutdown
  process.on('SIGINT', () => {
    closeConnection();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    closeConnection();
    process.exit(0);
  });

  await server.connect(transport);
}

main().catch((err) => {
  console.error('Fatal error starting MCP server:', err);
  closeConnection();
  process.exit(1);
});
