import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { env } from './env.js';

const { Pool } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let poolInstance = null;
let pgliteInstance = null;
let txLock = Promise.resolve();

function createPgliteAdapter(pglite) {
  const query = async (text, params = []) => {
    const res = await pglite.query(text, params);
    return {
      rows: res.rows || [],
      rowCount: res.affectedRows ?? (res.rows ? res.rows.length : 0),
    };
  };

  const connect = async () => {
    let releaseLock;
    const prevLock = txLock;
    txLock = new Promise((resolve) => {
      releaseLock = resolve;
    });
    await prevLock;

    let released = false;
    return {
      query,
      release: () => {
        if (!released) {
          released = true;
          releaseLock();
        }
      },
    };
  };

  return {
    query,
    connect,
    end: async () => {
      await pglite.close();
    },
    isPglite: true,
  };
}

export async function getPool() {
  if (poolInstance) return poolInstance;

  if (env.databaseUrl && !env.databaseUrl.startsWith('pglite://')) {
    let connectionString = env.databaseUrl;
    try {
      const parsed = new URL(connectionString);
      const sslMode = parsed.searchParams.get('sslmode');
      if (
        sslMode &&
        ['prefer', 'require', 'verify-ca'].includes(sslMode) &&
        !parsed.searchParams.has('uselibpqcompat')
      ) {
        parsed.searchParams.set('sslmode', 'verify-full');
        connectionString = parsed.toString();
      }
    } catch {
      // Keep raw connectionString if URL parsing fails
    }

    poolInstance = new Pool({
      connectionString,
    });
    poolInstance.on('error', (err) => {
      console.error('Unexpected PostgreSQL pool error:', err);
    });
    return poolInstance;
  }

  const { PGlite } = await import('@electric-sql/pglite');
  pgliteInstance = new PGlite();
  poolInstance = createPgliteAdapter(pgliteInstance);
  return poolInstance;
}

export async function query(text, params = []) {
  const pool = await getPool();
  return pool.query(text, params);
}

export async function withTransaction(fn) {
  const pool = await getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback error if transaction already aborted
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function initDb() {
  const pool = await getPool();
  const schemaPath = path.resolve(__dirname, '../../db/schema.sql');
  let schemaSql = fs.readFileSync(schemaPath, 'utf8');

  if (pool.isPglite) {
    // PGlite has gen_random_uuid() built-in without needing pgcrypto extension
    schemaSql = schemaSql.replace(/CREATE EXTENSION IF NOT EXISTS "pgcrypto";/gi, '');
  }

  if (pool.isPglite && pgliteInstance) {
    await pgliteInstance.exec(schemaSql);
  } else {
    await pool.query(schemaSql);
  }
}

export async function seedDatabase() {
  const adminEmail = env.adminEmail.toLowerCase().trim();
  const passwordHash = await bcrypt.hash(env.adminPassword, 10);

  await query(
    `INSERT INTO users (email, password_hash, name, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (email) DO NOTHING`,
    [adminEmail, passwordHash, 'Krikbuzz Admin']
  );

  await query(
    `INSERT INTO matches (id, title, team_a, team_b, max_overs, status, current_innings, current_seq)
     VALUES ('demo', 'India vs Australia — Live Demo', 'IND', 'AUS', 5, 'live', 1, 0)
     ON CONFLICT (id) DO NOTHING`
  );
}

export async function closeDb() {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
    pgliteInstance = null;
  }
}
