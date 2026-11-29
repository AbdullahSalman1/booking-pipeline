import express from 'express';
import path from 'node:path';
import { pool } from './db';

// This file only BUILDS the app; server.ts starts it.
// That way tests can use the app without opening a real port.
export const app = express();
app.use(express.json());

// Health check: used by the smoke test after deployment. No database needed.
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// List all bookings
app.get('/api/bookings', async (_req, res) => {
  const result = await pool.query('SELECT id, customer_name, date FROM bookings ORDER BY date');
  res.json(result.rows);
});

// Create a booking. Body: { "customerName": "Ana", "date": "2026-12-24" }
app.post('/api/bookings', async (req, res) => {
  const { customerName, date } = req.body ?? {};

  if (!customerName || !date) {
    res.status(400).json({ error: 'customerName and date are required' });
    return;
  }

  // $1, $2 placeholders: values are sent separately from the SQL -> no SQL injection.
  const result = await pool.query(
    'INSERT INTO bookings (customer_name, date) VALUES ($1, $2) RETURNING id, customer_name, date',
    [customerName, date],
  );
  res.status(201).json(result.rows[0]);
});

// Serve the built React app (copied into backend/public by the Dockerfile in step E).
app.use(express.static(path.join(__dirname, '..', 'public')));
