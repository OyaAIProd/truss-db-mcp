import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { executeReadOnlyQuery, isConnected } from '../lib/connection.js';
import { requirePro } from '../lib/license.js';

function toCsv(rows: Record<string, unknown>[], columns: string[]): string {
  if (rows.length === 0) return '';

  const header = columns.map(escapeCsvField).join(',');
  const dataRows = rows.map(row =>
    columns.map(col => escapeCsvField(String(row[col] ?? ''))).join(',')
  );

  return [header, ...dataRows].join('\n');
}

function escapeCsvField(field: string): string {
  if (field.includes(',') || field.includes('"') || field.includes('\n')) {
    return `"${field.replace(/"/g, '""')}"`;
  }
  return field;
}

export function registerExportData(server: McpServer): void {
  server.tool(
    'export_data',
    'Export query results as CSV or JSON. Requires Pro license.',
    {
      sql: z.string().describe('SELECT query to export'),
      format: z.enum(['csv', 'json']).describe('Export format: csv or json'),
    },
    async ({ sql, format }) => {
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

        // Always read-only for exports
        const result = executeReadOnlyQuery(sql);

        let data: string;
        if (format === 'csv') {
          data = toCsv(result.rows, result.columns);
        } else {
          data = JSON.stringify(result.rows, null, 2);
        }

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              data,
              row_count: result.rowCount,
              format,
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
