import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import type {
  DatabaseDialect,
  ConnectionInfo,
  TableInfo,
  TableSchema,
  ColumnInfo,
  IndexInfo,
  ForeignKeyInfo,
  QueryResult,
} from '../types.js';

// ── Connection State ────────────────────────────────────────────────

let currentDb: Database.Database | null = null;
let currentDialect: DatabaseDialect = 'sqlite';
let currentPath: string | null = null;

// ── SQLite Connection ───────────────────────────────────────────────

export function connectSqlite(dbPath: string): ConnectionInfo {
  const absPath = resolve(dbPath);

  if (!existsSync(absPath)) {
    throw new Error(`Database file not found: ${absPath}`);
  }

  // Close existing connection
  if (currentDb) {
    try { currentDb.close(); } catch { /* ignore */ }
  }

  currentDb = new Database(absPath, { readonly: false });
  currentDialect = 'sqlite';
  currentPath = absPath;

  // Enable WAL mode for better concurrency
  currentDb.pragma('journal_mode = WAL');

  const tables = listTableNames();
  const version = currentDb.pragma('user_version') as Array<{ user_version: number }>;
  const sqliteVersion = currentDb.prepare('SELECT sqlite_version() as v').get() as { v: string };

  return {
    connected: true,
    dialect: 'sqlite',
    tables,
    version: `SQLite ${sqliteVersion.v}`,
    path: absPath,
  };
}

// ── Connection Accessors ────────────────────────────────────────────

export function getDb(): Database.Database {
  if (!currentDb) {
    throw new Error('No database connected. Use the connect tool first.');
  }
  return currentDb;
}

export function getDialect(): DatabaseDialect {
  return currentDialect;
}

export function isConnected(): boolean {
  return currentDb !== null;
}

export function closeConnection(): void {
  if (currentDb) {
    try { currentDb.close(); } catch { /* ignore */ }
    currentDb = null;
    currentPath = null;
  }
}

// ── Table Operations ────────────────────────────────────────────────

function listTableNames(): string[] {
  const db = getDb();
  const rows = db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  ).all() as Array<{ name: string }>;
  return rows.map(r => r.name);
}

export function listTables(): TableInfo[] {
  const db = getDb();
  const tableNames = listTableNames();
  const results: TableInfo[] = [];

  for (const tableName of tableNames) {
    const columns = getColumnInfo(tableName);
    const countRow = db.prepare(`SELECT COUNT(*) as cnt FROM "${tableName}"`).get() as { cnt: number };

    results.push({
      name: tableName,
      columns,
      rowCount: countRow.cnt,
    });
  }

  return results;
}

export function describeTable(tableName: string): TableSchema {
  const db = getDb();

  // Verify table exists
  const exists = db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name = ?"
  ).get(tableName) as { name: string } | undefined;

  if (!exists) {
    throw new Error(`Table "${tableName}" not found.`);
  }

  const columns = getColumnInfo(tableName);
  const indexes = getIndexInfo(tableName);
  const foreignKeys = getForeignKeyInfo(tableName);
  const countRow = db.prepare(`SELECT COUNT(*) as cnt FROM "${tableName}"`).get() as { cnt: number };

  // Get CREATE TABLE statement
  const createRow = db.prepare(
    "SELECT sql FROM sqlite_master WHERE type='table' AND name = ?"
  ).get(tableName) as { sql: string };

  return {
    name: tableName,
    columns,
    rowCount: countRow.cnt,
    indexes,
    foreignKeys,
    createSql: createRow.sql,
  };
}

function getColumnInfo(tableName: string): ColumnInfo[] {
  const db = getDb();
  const rows = db.pragma(`table_info("${tableName}")`) as Array<{
    cid: number;
    name: string;
    type: string;
    notnull: number;
    dflt_value: string | null;
    pk: number;
  }>;

  return rows.map(r => ({
    name: r.name,
    type: r.type || 'ANY',
    nullable: r.notnull === 0,
    defaultValue: r.dflt_value,
    primaryKey: r.pk > 0,
  }));
}

function getIndexInfo(tableName: string): IndexInfo[] {
  const db = getDb();
  const indexes = db.pragma(`index_list("${tableName}")`) as Array<{
    seq: number;
    name: string;
    unique: number;
    origin: string;
    partial: number;
  }>;

  return indexes.map(idx => {
    const cols = db.pragma(`index_info("${idx.name}")`) as Array<{
      seqno: number;
      cid: number;
      name: string;
    }>;

    return {
      name: idx.name,
      columns: cols.map(c => c.name),
      unique: idx.unique === 1,
    };
  });
}

function getForeignKeyInfo(tableName: string): ForeignKeyInfo[] {
  const db = getDb();
  const fks = db.pragma(`foreign_key_list("${tableName}")`) as Array<{
    id: number;
    seq: number;
    table: string;
    from: string;
    to: string;
    on_update: string;
    on_delete: string;
    match: string;
  }>;

  return fks.map(fk => ({
    column: fk.from,
    referencedTable: fk.table,
    referencedColumn: fk.to,
  }));
}

// ── Query Execution ─────────────────────────────────────────────────

const WRITE_PATTERN = /^\s*(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|REPLACE|MERGE)\b/i;

export function isWriteQuery(sql: string): boolean {
  return WRITE_PATTERN.test(sql);
}

export function executeQuery(sql: string, params: unknown[] = []): QueryResult {
  const db = getDb();
  const start = performance.now();

  const stmt = db.prepare(sql);
  let rows: Record<string, unknown>[];

  if (isWriteQuery(sql)) {
    const info = stmt.run(...params);
    rows = [{ changes: info.changes, lastInsertRowid: Number(info.lastInsertRowid) }];
  } else {
    rows = stmt.all(...params) as Record<string, unknown>[];
  }

  const executionTimeMs = Math.round((performance.now() - start) * 100) / 100;

  // Extract column names
  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

  return {
    rows,
    columns,
    rowCount: rows.length,
    executionTimeMs,
  };
}

export function executeReadOnlyQuery(sql: string, params: unknown[] = []): QueryResult {
  if (isWriteQuery(sql)) {
    throw new Error(
      'Write operations (INSERT, UPDATE, DELETE, DROP, ALTER, CREATE, TRUNCATE) are not allowed in free tier. ' +
      'Upgrade to Pro for full write access: https://truss.dev/pricing'
    );
  }
  return executeQuery(sql, params);
}

// ── EXPLAIN ─────────────────────────────────────────────────────────

export function explainQuery(sql: string): string {
  const db = getDb();
  const rows = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as Array<{
    id: number;
    parent: number;
    notused: number;
    detail: string;
  }>;

  return rows.map(r => `${' '.repeat(r.id * 2)}${r.detail}`).join('\n');
}
