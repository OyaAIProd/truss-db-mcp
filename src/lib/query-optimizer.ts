import { explainQuery, getDb, listTables } from './connection.js';
import type { QueryOptimizationResult, OptimizationSuggestion } from '../types.js';

export function optimizeQuery(sql: string): QueryOptimizationResult {
  const explainPlan = explainQuery(sql);
  const suggestions = analyzeExplainPlan(explainPlan, sql);
  const estimatedImprovement = estimateImprovement(suggestions);

  return {
    explainPlan,
    suggestions,
    estimatedImprovement,
  };
}

function analyzeExplainPlan(plan: string, sql: string): OptimizationSuggestion[] {
  const suggestions: OptimizationSuggestion[] = [];
  const lines = plan.split('\n');

  // Detect full table scans
  const scanPattern = /SCAN (?:TABLE )?(\w+)/gi;
  const scannedTables = new Set<string>();

  for (const line of lines) {
    let match;
    while ((match = scanPattern.exec(line)) !== null) {
      scannedTables.add(match[1]);
    }
  }

  // For each full scan, check if WHERE clause references columns that could be indexed
  if (scannedTables.size > 0) {
    const whereColumns = extractWhereColumns(sql);

    for (const table of scannedTables) {
      const tableCols = whereColumns.filter(wc => {
        // Column might be qualified (table.col) or unqualified
        return wc.table === table || wc.table === null;
      });

      if (tableCols.length > 0) {
        const existingIndexes = getExistingIndexes(table);
        const indexedColumns = new Set(existingIndexes.flatMap(idx => idx.columns));

        for (const col of tableCols) {
          if (!indexedColumns.has(col.column)) {
            suggestions.push({
              type: 'index',
              description: `Table "${table}" is doing a full scan. Consider adding an index on column "${col.column}" used in WHERE clause.`,
              sql: `CREATE INDEX idx_${table}_${col.column} ON "${table}"("${col.column}");`,
            });
          }
        }

        if (tableCols.length === 0) {
          suggestions.push({
            type: 'warning',
            description: `Full table scan on "${table}". This may be intentional if you need all rows, but can be slow on large tables.`,
          });
        }
      } else {
        suggestions.push({
          type: 'warning',
          description: `Full table scan on "${table}". No WHERE clause filtering detected for this table.`,
        });
      }
    }
  }

  // Detect subquery patterns that could be JOINs
  if (/\bIN\s*\(\s*SELECT\b/i.test(sql)) {
    suggestions.push({
      type: 'rewrite',
      description: 'Consider rewriting IN (SELECT ...) as a JOIN, which is often faster for large datasets.',
    });
  }

  // Detect SELECT * usage
  if (/SELECT\s+\*/i.test(sql)) {
    suggestions.push({
      type: 'rewrite',
      description: 'Consider selecting only the columns you need instead of SELECT *. This reduces I/O and memory usage.',
    });
  }

  // Detect missing LIMIT
  if (!/\bLIMIT\b/i.test(sql) && /^\s*SELECT\b/i.test(sql)) {
    suggestions.push({
      type: 'warning',
      description: 'Query has no LIMIT clause. For large tables, consider adding LIMIT to avoid returning excessive rows.',
    });
  }

  // Detect LIKE with leading wildcard
  if (/LIKE\s+['"]%/i.test(sql)) {
    suggestions.push({
      type: 'warning',
      description: 'LIKE pattern with leading wildcard (%) prevents index usage. Consider full-text search for better performance.',
    });
  }

  // Detect ORDER BY without index
  const orderByMatch = sql.match(/ORDER\s+BY\s+(\w+(?:\.\w+)?)/i);
  if (orderByMatch) {
    const orderCol = orderByMatch[1].includes('.') ? orderByMatch[1].split('.')[1] : orderByMatch[1];
    suggestions.push({
      type: 'index',
      description: `If sorting is slow, consider indexing the ORDER BY column "${orderCol}".`,
    });
  }

  // If no scan detected, query uses indexes well
  if (scannedTables.size === 0 && suggestions.length === 0) {
    suggestions.push({
      type: 'rewrite',
      description: 'Query already uses indexes effectively. No major optimizations needed.',
    });
  }

  return suggestions;
}

interface WhereColumn {
  table: string | null;
  column: string;
}

function extractWhereColumns(sql: string): WhereColumn[] {
  const columns: WhereColumn[] = [];

  // Match WHERE and AND/OR conditions
  const whereMatch = sql.match(/WHERE\s+([\s\S]*?)(?:ORDER\s+BY|GROUP\s+BY|HAVING|LIMIT|$)/i);
  if (!whereMatch) return columns;

  const whereClause = whereMatch[1];

  // Extract column references from conditions
  const colPattern = /(\w+)\.(\w+)\s*(?:=|!=|<>|>=|<=|>|<|LIKE|IN|IS|BETWEEN)/gi;
  let match;

  while ((match = colPattern.exec(whereClause)) !== null) {
    columns.push({ table: match[1], column: match[2] });
  }

  // Also match unqualified columns
  const unqualPattern = /(?:^|\bAND\b|\bOR\b|\bWHERE\b)\s+(\w+)\s*(?:=|!=|<>|>=|<=|>|<|LIKE|IN|IS|BETWEEN)/gi;
  while ((match = unqualPattern.exec(whereClause)) !== null) {
    if (!['AND', 'OR', 'NOT', 'WHERE', 'BETWEEN', 'IN', 'LIKE', 'IS'].includes(match[1].toUpperCase())) {
      columns.push({ table: null, column: match[1] });
    }
  }

  return columns;
}

function getExistingIndexes(tableName: string): Array<{ name: string; columns: string[] }> {
  try {
    const db = getDb();
    const indexes = db.pragma(`index_list("${tableName}")`) as Array<{
      name: string;
      unique: number;
    }>;

    return indexes.map(idx => {
      const cols = db.pragma(`index_info("${idx.name}")`) as Array<{ name: string }>;
      return { name: idx.name, columns: cols.map(c => c.name) };
    });
  } catch {
    return [];
  }
}

function estimateImprovement(suggestions: OptimizationSuggestion[]): string {
  const indexSuggestions = suggestions.filter(s => s.type === 'index').length;
  const rewriteSuggestions = suggestions.filter(s => s.type === 'rewrite').length;
  const warnings = suggestions.filter(s => s.type === 'warning').length;

  if (indexSuggestions === 0 && rewriteSuggestions === 0) {
    return 'Query is already well-optimized.';
  }

  if (indexSuggestions > 0) {
    return `Adding ${indexSuggestions} index(es) could improve performance significantly, especially on large tables (10x-100x for indexed lookups vs full scans).`;
  }

  if (rewriteSuggestions > 0) {
    return 'Query rewrite may improve performance by 2x-10x depending on data size.';
  }

  return 'Minor optimizations possible. See suggestions for details.';
}
