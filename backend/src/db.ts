import { Pool } from 'pg';

// Connection details come from the environment, never from the code:
// - CI:         set by the test-backend job (points to the Postgres service container)
// - production: injected from a secret
// The Pool connects lazily (on the first query), so importing this file needs no database.
export const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Creates the bookings table if it doesn't exist yet.
// IF NOT EXISTS makes it safe to call on every start (idempotent).
export async function initDb(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS bookings (
      id            SERIAL PRIMARY KEY,
      customer_name TEXT NOT NULL,
      date          DATE NOT NULL,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
}
