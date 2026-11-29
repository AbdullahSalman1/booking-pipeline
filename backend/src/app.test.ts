// Backend tests, run by `npm test` (Jest) locally and in the `test-backend` CI job.
//
// supertest sends fake HTTP requests straight to `app` — no real server or port needed.
// That's why app.ts and server.ts are separate files.
//
// The bookings tests need PostgreSQL:
//   - In CI: the `postgres` service container in ci-cd.yml + DATABASE_URL env var.
//   - Locally: start one with Docker (see the instructions in the chat), then run
//       PowerShell:  $env:DATABASE_URL="postgres://test:test@localhost:5432/booking_test"; npm test
import request from 'supertest';
import { app } from './app';
import { initDb, pool } from './db';

// ───────────── Unit test: no database needed ─────────────
// Fully written as an EXAMPLE of the pattern. Use it as a model for the TODOs below.
describe('GET /health', () => {
  it('returns 200 and { status: "ok" }', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

// ───────────── Integration tests: real PostgreSQL ─────────────
describe('Bookings API', () => {
  // Runs ONCE before all tests in this block.
  beforeAll(async () => {
    // TODO 1: create the table. Hint: await initDb();
    await initDb();
  });

  // Runs before EACH test -> every test starts with an empty table,
  // so tests don't depend on each other (and can run in any order).
  beforeEach(async () => {
    // TODO 2: empty the table.
    // Hint: await pool.query('TRUNCATE bookings RESTART IDENTITY');
    await pool.query('TRUNCATE bookings RESTART IDENTITY');
  });

  // Runs ONCE at the end: close DB connections, otherwise Jest hangs and never exits.
  afterAll(async () => {
    // TODO 3: Hint: await pool.end();
    await pool.end();
  });

  it('POST /api/bookings creates a booking (201)', async () => {
    // TODO 4:
    // - send: await request(app).post('/api/bookings').send({ customerName: 'Ana', date: '2026-12-24' })
    // - expect status 201
    // - expect res.body.customer_name to be 'Ana'
    // - expect res.body.id to be defined  (hint: .toBeDefined())
    const res = await request(app)
      .post('/api/bookings')
      .send({ customerName: 'Ana', date: '2026-12-24' });
    expect(res.status).toBe(201);
    expect(res.body.customer_name).toBe('Ana');
    expect(res.body.id).toBeDefined();
  });

  it('POST /api/bookings rejects missing fields (400)', async () => {
    // TODO 5:
    // - send a body WITHOUT a date, e.g. { customerName: 'Ana' }
    // - expect status 400
    // - expect res.body.error to be defined
    const res = await request(app).post('/api/bookings').send({ customerName: 'Ana' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });

  it('GET /api/bookings lists created bookings', async () => {
    // TODO 6:
    // - create 2 bookings with POST (like TODO 4)
    // - GET /api/bookings
    // - expect status 200
    // - expect res.body to have length 2  (hint: .toHaveLength(2))
    await request(app).post('/api/bookings').send({ customerName: 'Ana', date: '2026-12-24' });
    await request(app).post('/api/bookings').send({ customerName: 'Bob', date: '2026-12-25' });
    const res = await request(app).get('/api/bookings');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
  });
});
