import { homedir } from 'node:os';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import type { TrussConfig } from '../types.js';

const DATA_DIR = join(homedir(), '.truss');

// Ensure data directory exists on import
try {
  mkdirSync(DATA_DIR, { recursive: true });
} catch {
  // ignore -- directory already exists
}

export function getConfig(): TrussConfig {
  return {
    licenseKey: process.env.TRUSS_LICENSE_KEY,
    databaseUrl: process.env.DATABASE_URL,
    dbHost: process.env.DB_HOST,
    dbPort: process.env.DB_PORT ? parseInt(process.env.DB_PORT, 10) : undefined,
    dbName: process.env.DB_NAME,
    dbUser: process.env.DB_USER,
    dbPassword: process.env.DB_PASSWORD,
    anthropicApiKey: process.env.ANTHROPIC_API_KEY,
    openaiApiKey: process.env.OPENAI_API_KEY,
    trussApiBaseUrl: process.env.TRUSS_API_BASE_URL || 'https://api.truss.dev',
    dataDir: DATA_DIR,
  };
}

export function getDataDir(): string {
  return DATA_DIR;
}
