import { getConfig } from './config.js';
import { listTables, executeQuery } from './connection.js';
import type { NaturalLanguageQueryResult, TableInfo } from '../types.js';

// ── Schema Summary ──────────────────────────────────────────────────

function buildSchemaContext(filterTables?: string[]): string {
  const tables = listTables();
  const relevant = filterTables
    ? tables.filter(t => filterTables.includes(t.name))
    : tables;

  return relevant.map(t => formatTableSchema(t)).join('\n\n');
}

function formatTableSchema(t: TableInfo): string {
  const cols = t.columns.map(c => {
    const parts = [`  ${c.name} ${c.type}`];
    if (c.primaryKey) parts.push('PRIMARY KEY');
    if (!c.nullable) parts.push('NOT NULL');
    if (c.defaultValue !== null) parts.push(`DEFAULT ${c.defaultValue}`);
    return parts.join(' ');
  }).join(',\n');

  return `TABLE ${t.name} (${t.rowCount} rows):\n${cols}`;
}

// ── AI Providers ────────────────────────────────────────────────────

interface AiResponse {
  sql: string;
  explanation: string;
}

async function callAnthropic(prompt: string, apiKey: string): Promise<AiResponse> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1024,
      messages: [{
        role: 'user',
        content: prompt,
      }],
    }),
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Anthropic API error (${response.status}): ${body}`);
  }

  const data = await response.json() as {
    content: Array<{ type: string; text: string }>;
  };

  const text = data.content.find(c => c.type === 'text')?.text ?? '';
  return parseAiResponse(text);
}

async function callOpenAI(prompt: string, apiKey: string): Promise<AiResponse> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      messages: [{
        role: 'user',
        content: prompt,
      }],
      max_tokens: 1024,
    }),
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`OpenAI API error (${response.status}): ${body}`);
  }

  const data = await response.json() as {
    choices: Array<{ message: { content: string } }>;
  };

  const text = data.choices[0]?.message?.content ?? '';
  return parseAiResponse(text);
}

function parseAiResponse(text: string): AiResponse {
  // Extract SQL from code blocks or raw text
  const sqlMatch = text.match(/```sql\n([\s\S]*?)```/);
  const sql = sqlMatch ? sqlMatch[1].trim() : extractSqlFromText(text);

  // Extract explanation (everything that is not the SQL block)
  const explanation = text
    .replace(/```sql[\s\S]*?```/, '')
    .replace(/^SQL:\s*/mi, '')
    .trim()
    || 'Query generated from natural language.';

  if (!sql) {
    throw new Error('AI did not produce a valid SQL query. Try rephrasing your question.');
  }

  return { sql, explanation };
}

function extractSqlFromText(text: string): string {
  // Try to find a SELECT/WITH statement in the text
  const match = text.match(/((?:WITH|SELECT)\b[\s\S]*?;)/i);
  return match ? match[1].trim() : '';
}

// ── Public API ──────────────────────────────────────────────────────

export async function naturalLanguageToSql(
  question: string,
  filterTables?: string[]
): Promise<NaturalLanguageQueryResult> {
  const config = getConfig();

  if (!config.anthropicApiKey && !config.openaiApiKey) {
    throw new Error(
      'Natural language queries require an AI API key. ' +
      'Set ANTHROPIC_API_KEY or OPENAI_API_KEY in your environment.'
    );
  }

  const schema = buildSchemaContext(filterTables);

  const prompt = `You are a SQL query generator. Given the database schema below and a natural language question, generate the correct SQL query.

DATABASE SCHEMA:
${schema}

QUESTION: ${question}

Respond with:
1. The SQL query in a \`\`\`sql code block
2. A brief explanation of what the query does

Important:
- Use only tables and columns that exist in the schema above
- Write SQLite-compatible SQL
- Use appropriate JOINs when data spans multiple tables
- Always include a LIMIT if the result could be large (default LIMIT 100)`;

  let aiResult: AiResponse;

  if (config.anthropicApiKey) {
    aiResult = await callAnthropic(prompt, config.anthropicApiKey);
  } else {
    aiResult = await callOpenAI(prompt, config.openaiApiKey!);
  }

  // Execute the generated SQL
  const results = executeQuery(aiResult.sql);

  return {
    sql: aiResult.sql,
    explanation: aiResult.explanation,
    results,
  };
}

export async function generateMigrationSql(
  description: string,
  dialect: string = 'sqlite'
): Promise<{ upSql: string; downSql: string }> {
  const config = getConfig();

  if (!config.anthropicApiKey && !config.openaiApiKey) {
    throw new Error(
      'Migration generation requires an AI API key. ' +
      'Set ANTHROPIC_API_KEY or OPENAI_API_KEY in your environment.'
    );
  }

  let schemaContext = '';
  try {
    schemaContext = buildSchemaContext();
  } catch {
    // No connection -- generate migration without existing schema context
  }

  const prompt = `You are a database migration generator. Generate SQL migration statements for the following change.

${schemaContext ? `EXISTING SCHEMA:\n${schemaContext}\n\n` : ''}DIALECT: ${dialect}
CHANGE DESCRIPTION: ${description}

Respond with two SQL code blocks:

1. UP migration (apply the change):
\`\`\`sql
-- up migration here
\`\`\`

2. DOWN migration (revert the change):
\`\`\`sql
-- down migration here
\`\`\`

Important:
- Use IF EXISTS / IF NOT EXISTS where appropriate
- Make migrations idempotent when possible
- Use correct syntax for the ${dialect} dialect`;

  let text: string;

  if (config.anthropicApiKey) {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.anthropicApiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 2048,
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`Anthropic API error: ${response.status}`);
    const data = await response.json() as { content: Array<{ type: string; text: string }> };
    text = data.content.find(c => c.type === 'text')?.text ?? '';
  } else {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.openaiApiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 2048,
      }),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`OpenAI API error: ${response.status}`);
    const data = await response.json() as { choices: Array<{ message: { content: string } }> };
    text = data.choices[0]?.message?.content ?? '';
  }

  // Parse two SQL blocks from response
  const sqlBlocks = [...text.matchAll(/```sql\n([\s\S]*?)```/g)].map(m => m[1].trim());

  if (sqlBlocks.length < 2) {
    // Try to split on common markers
    const upMatch = text.match(/(?:UP|up|Up)[:\s]*\n*```sql\n([\s\S]*?)```/);
    const downMatch = text.match(/(?:DOWN|down|Down)[:\s]*\n*```sql\n([\s\S]*?)```/);

    return {
      upSql: upMatch?.[1]?.trim() || sqlBlocks[0] || '-- Could not generate up migration',
      downSql: downMatch?.[1]?.trim() || sqlBlocks[1] || '-- Could not generate down migration',
    };
  }

  return {
    upSql: sqlBlocks[0],
    downSql: sqlBlocks[1],
  };
}
