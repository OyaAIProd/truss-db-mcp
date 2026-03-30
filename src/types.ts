// ── License Types ────────────────────────────────────────────────────

export type LicenseTier = 'free' | 'pro';

export interface LicenseStatus {
  tier: LicenseTier;
  valid: boolean;
  expiresAt: string | null;
}

// ── Config Types ────────────────────────────────────────────────────

export interface TrussConfig {
  licenseKey?: string;
  databaseUrl?: string;
  dbHost?: string;
  dbPort?: number;
  dbName?: string;
  dbUser?: string;
  dbPassword?: string;
  anthropicApiKey?: string;
  openaiApiKey?: string;
  trussApiBaseUrl: string;
  dataDir: string;
}

// ── Database Types ──────────────────────────────────────────────────

export type DatabaseDialect = 'sqlite' | 'postgresql' | 'mysql';

export interface ColumnInfo {
  name: string;
  type: string;
  nullable: boolean;
  defaultValue: string | null;
  primaryKey: boolean;
}

export interface IndexInfo {
  name: string;
  columns: string[];
  unique: boolean;
}

export interface ForeignKeyInfo {
  column: string;
  referencedTable: string;
  referencedColumn: string;
}

export interface TableInfo {
  name: string;
  columns: ColumnInfo[];
  rowCount: number;
}

export interface TableSchema extends TableInfo {
  indexes: IndexInfo[];
  foreignKeys: ForeignKeyInfo[];
  createSql: string;
}

export interface QueryResult {
  rows: Record<string, unknown>[];
  columns: string[];
  rowCount: number;
  executionTimeMs: number;
}

export interface ConnectionInfo {
  connected: boolean;
  dialect: DatabaseDialect;
  tables: string[];
  version: string;
  path?: string;
}

// ── AI Query Types ──────────────────────────────────────────────────

export interface NaturalLanguageQueryResult {
  sql: string;
  explanation: string;
  results: QueryResult;
}

// ── Query Optimizer Types ───────────────────────────────────────────

export interface OptimizationSuggestion {
  type: 'index' | 'rewrite' | 'warning';
  description: string;
  sql?: string;
}

export interface QueryOptimizationResult {
  explainPlan: string;
  suggestions: OptimizationSuggestion[];
  estimatedImprovement: string;
}

// ── Migration Types ─────────────────────────────────────────────────

export interface MigrationResult {
  upSql: string;
  downSql: string;
}

// ── Export Types ─────────────────────────────────────────────────────

export type ExportFormat = 'csv' | 'json';

export interface ExportResult {
  data: string;
  rowCount: number;
  format: ExportFormat;
}
