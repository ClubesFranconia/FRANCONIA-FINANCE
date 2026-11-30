import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { Pool, type PoolClient } from 'pg';
import { DEFAULT_CATEGORIES, DEFAULT_CLUBS, DEFAULT_ORGANIZATION } from '../lib/defaults.ts';

export type SqlParam = string | number | boolean | null | undefined;

export interface SqlRunner {
  query<T extends Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  execute(sql: string, params?: SqlParam[]): Promise<void>;
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS organizations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    church_name TEXT NOT NULL,
    association TEXT NOT NULL,
    currency TEXT NOT NULL,
    timezone TEXT NOT NULL,
    fiscal_year INTEGER NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS clubs (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    short_name TEXT NOT NULL,
    type TEXT NOT NULL,
    is_parent_entity INTEGER NOT NULL DEFAULT 0,
    director_name TEXT,
    treasurer_name TEXT,
    active INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    uid TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL DEFAULT '',
    display_name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL,
    club_id TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    password_hash TEXT NOT NULL,
    assigned_by_uid TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS transaction_categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    record_number TEXT NOT NULL,
    type TEXT NOT NULL,
    status TEXT NOT NULL,
    is_internal_transfer INTEGER NOT NULL DEFAULT 0,
    transfer_id TEXT,
    is_reversal INTEGER NOT NULL DEFAULT 0,
    reversed_tx_id TEXT,
    concept TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    amount DOUBLE PRECISION NOT NULL,
    date TEXT NOT NULL,
    period_key TEXT NOT NULL,
    club_id TEXT NOT NULL,
    category_id TEXT NOT NULL,
    category_name TEXT NOT NULL,
    counterparty TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    account_type TEXT NOT NULL DEFAULT 'caja_general',
    notes TEXT NOT NULL DEFAULT '',
    attachment_id TEXT,
    attachment_name TEXT,
    created_by_uid TEXT NOT NULL,
    created_by_name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_by_uid TEXT,
    updated_by_name TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS transfers (
    id TEXT PRIMARY KEY,
    transfer_code TEXT NOT NULL,
    from_club_id TEXT NOT NULL,
    to_club_id TEXT NOT NULL,
    from_account_type TEXT NOT NULL DEFAULT 'caja_general',
    to_account_type TEXT NOT NULL DEFAULT 'caja_general',
    amount DOUBLE PRECISION NOT NULL,
    date TEXT NOT NULL,
    period_key TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,
    outbound_tx_id TEXT NOT NULL,
    inbound_tx_id TEXT NOT NULL,
    created_by_uid TEXT NOT NULL,
    created_by_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS budgets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    scope_type TEXT NOT NULL,
    club_id TEXT NOT NULL,
    fiscal_year INTEGER NOT NULL,
    allocated_amount DOUBLE PRECISION NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,
    created_by_uid TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS budget_items (
    id TEXT PRIMARY KEY,
    budget_id TEXT NOT NULL,
    category_id TEXT NOT NULL,
    category_name TEXT NOT NULL,
    description TEXT NOT NULL,
    allocated_amount DOUBLE PRECISION NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    preview_data TEXT,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    club_id TEXT NOT NULL,
    uploaded_by_uid TEXT NOT NULL,
    uploaded_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    club_id TEXT NOT NULL,
    summary TEXT NOT NULL,
    before_summary TEXT,
    after_summary TEXT,
    actor_uid TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS accounting_periods (
    id TEXT PRIMARY KEY,
    period_key TEXT NOT NULL,
    period_type TEXT NOT NULL,
    year INTEGER NOT NULL,
    month INTEGER,
    status TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    closed_by_uid TEXT,
    closed_by_name TEXT,
    closed_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    severity TEXT NOT NULL,
    club_id TEXT NOT NULL,
    created_by_uid TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
];

let pgPool: Pool | null = null;
let sqliteDb: DatabaseSync | null = null;
let schemaReadyPromise: Promise<void> | null = null;

function isPostgresEnabled(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

export function isEphemeralVercelWithoutDatabase(): boolean {
  return process.env.VERCEL === '1' && !isPostgresEnabled();
}

function getPgPool(): Pool {
  if (!pgPool) {
    const connStr = process.env.DATABASE_URL!.trim();
    const isLocal = connStr.includes('localhost') || connStr.includes('127.0.0.1');
    pgPool = new Pool({
      connectionString: connStr,
      ssl:
        process.env.DATABASE_SSL === 'false' || isLocal
          ? false
          : { rejectUnauthorized: false },
      max: 5,
    });
  }
  return pgPool;
}

function getSqliteDb(): DatabaseSync {
  if (!sqliteDb) {
    const customPath = process.env.SQLITE_DB_PATH?.trim();
    const baseDir = process.env.VERCEL === '1' ? '/tmp' : path.resolve(process.cwd(), 'data');
    if (!customPath && !fs.existsSync(baseDir)) {
      fs.mkdirSync(baseDir, { recursive: true });
    }
    const dbPath = customPath || path.join(baseDir, 'franconia.sqlite');
    sqliteDb = new DatabaseSync(dbPath);
    sqliteDb.exec('PRAGMA journal_mode = WAL;');
  }
  return sqliteDb;
}

function toSqliteQuery(sql: string, params: SqlParam[] = []): { sql: string; values: SQLInputValue[] } {
  const values: SQLInputValue[] = [];
  const transformedSql = sql.replace(/\$(\d+)/g, (_, numStr: string) => {
    const idx = Number(numStr) - 1;
    const raw = params[idx];
    if (raw === undefined || raw === null) {
      values.push(null);
    } else if (typeof raw === 'boolean') {
      values.push(raw ? 1 : 0);
    } else {
      values.push(raw);
    }
    return '?';
  });
  return { sql: transformedSql, values };
}

function createPgRunner(client: Pool | PoolClient): SqlRunner {
  return {
    async query<T extends Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      const normalized = params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : p));
      const res = await client.query(sql, normalized);
      return res.rows as T[];
    },
    async execute(sql: string, params: SqlParam[] = []): Promise<void> {
      const normalized = params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : p));
      await client.query(sql, normalized);
    },
  };
}

function createSqliteRunner(db: DatabaseSync): SqlRunner {
  return {
    async query<T extends Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      const { sql: qSql, values } = toSqliteQuery(sql, params);
      const stmt = db.prepare(qSql);
      return stmt.all(...values) as T[];
    },
    async execute(sql: string, params: SqlParam[] = []): Promise<void> {
      const { sql: qSql, values } = toSqliteQuery(sql, params);
      const stmt = db.prepare(qSql);
      stmt.run(...values);
    },
  };
}

export async function dbQuery<T extends Record<string, unknown>>(
  sql: string,
  params: SqlParam[] = []
): Promise<T[]> {
  await ensureDatabaseReady();
  if (isPostgresEnabled()) {
    return createPgRunner(getPgPool()).query<T>(sql, params);
  }
  return createSqliteRunner(getSqliteDb()).query<T>(sql, params);
}

export async function dbExecute(sql: string, params: SqlParam[] = []): Promise<void> {
  await ensureDatabaseReady();
  if (isPostgresEnabled()) {
    return createPgRunner(getPgPool()).execute(sql, params);
  }
  return createSqliteRunner(getSqliteDb()).execute(sql, params);
}

export async function withDbTransaction<T>(fn: (runner: SqlRunner) => Promise<T>): Promise<T> {
  await ensureDatabaseReady();
  if (isPostgresEnabled()) {
    const client = await getPgPool().connect();
    try {
      await client.query('BEGIN');
      const result = await fn(createPgRunner(client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  const db = getSqliteDb();
  const runner = createSqliteRunner(db);
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = await fn(runner);
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

async function seedDefaultsIfNeeded(runner: SqlRunner): Promise<void> {
  const existingOrg = await runner.query<{ id: string }>(
    'SELECT id FROM organizations WHERE id = $1',
    [DEFAULT_ORGANIZATION.id]
  );
  if (existingOrg.length === 0) {
    const nowIso = new Date().toISOString();
    await runner.execute(
      `INSERT INTO organizations (id, name, church_name, association, currency, timezone, fiscal_year, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        DEFAULT_ORGANIZATION.id,
        DEFAULT_ORGANIZATION.name,
        DEFAULT_ORGANIZATION.churchName,
        DEFAULT_ORGANIZATION.association,
        DEFAULT_ORGANIZATION.currency,
        DEFAULT_ORGANIZATION.timezone,
        DEFAULT_ORGANIZATION.fiscalYear,
        nowIso,
      ]
    );
  }

  for (const club of DEFAULT_CLUBS) {
    const found = await runner.query<{ id: string }>('SELECT id FROM clubs WHERE id = $1', [club.id]);
    if (found.length === 0) {
      await runner.execute(
        `INSERT INTO clubs (id, name, short_name, type, is_parent_entity, director_name, treasurer_name, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          club.id,
          club.name,
          club.shortName,
          club.type,
          club.isParentEntity ? 1 : 0,
          club.directorName || '',
          club.treasurerName || '',
          club.active ? 1 : 0,
        ]
      );
    }
  }

  for (const cat of DEFAULT_CATEGORIES) {
    const found = await runner.query<{ id: string }>(
      'SELECT id FROM transaction_categories WHERE id = $1',
      [cat.id]
    );
    if (found.length === 0) {
      await runner.execute(
        `INSERT INTO transaction_categories (id, name, type, description, active)
         VALUES ($1, $2, $3, $4, $5)`,
        [cat.id, cat.name, cat.type, cat.description || '', cat.active ? 1 : 0]
      );
    }
  }

  const periods = await runner.query<{ id: string }>('SELECT id FROM accounting_periods LIMIT 1');
  if (periods.length === 0) {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const periodKey = `${year}-${String(month).padStart(2, '0')}`;
    await runner.execute(
      `INSERT INTO accounting_periods (id, period_key, period_type, year, month, status, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [periodKey, periodKey, 'mensual', year, month, 'abierto', 'Período mensual inicial']
    );
  }
}

async function runAccountColumnMigrationsPg(runner: SqlRunner): Promise<void> {
  await runner.execute(
    `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS account_type TEXT NOT NULL DEFAULT 'caja_general'`
  );
  await runner.execute(
    `ALTER TABLE transfers ADD COLUMN IF NOT EXISTS from_account_type TEXT NOT NULL DEFAULT 'caja_general'`
  );
  await runner.execute(
    `ALTER TABLE transfers ADD COLUMN IF NOT EXISTS to_account_type TEXT NOT NULL DEFAULT 'caja_general'`
  );
}

function runAccountColumnMigrationsSqlite(db: DatabaseSync): void {
  const txCols = db.prepare('PRAGMA table_info(transactions)').all() as { name: string }[];
  if (!txCols.some((c) => c.name === 'account_type')) {
    db.exec(`ALTER TABLE transactions ADD COLUMN account_type TEXT NOT NULL DEFAULT 'caja_general'`);
  }
  const trfCols = db.prepare('PRAGMA table_info(transfers)').all() as { name: string }[];
  if (!trfCols.some((c) => c.name === 'from_account_type')) {
    db.exec(`ALTER TABLE transfers ADD COLUMN from_account_type TEXT NOT NULL DEFAULT 'caja_general'`);
  }
  if (!trfCols.some((c) => c.name === 'to_account_type')) {
    db.exec(`ALTER TABLE transfers ADD COLUMN to_account_type TEXT NOT NULL DEFAULT 'caja_general'`);
  }
}

export async function ensureDatabaseReady(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      if (isPostgresEnabled()) {
        const runner = createPgRunner(getPgPool());
        for (const stmt of SCHEMA_STATEMENTS) {
          await runner.execute(stmt);
        }
        await runAccountColumnMigrationsPg(runner);
        await seedDefaultsIfNeeded(runner);
      } else {
        const db = getSqliteDb();
        for (const stmt of SCHEMA_STATEMENTS) {
          db.exec(stmt);
        }
        runAccountColumnMigrationsSqlite(db);
        await seedDefaultsIfNeeded(createSqliteRunner(db));
      }
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}
