// Entry point: `npm start` runs `node dist/server.js` (this file, compiled).
// app.ts only BUILDS the app; this file STARTS it.
import { app } from './app';
import { initDb } from './db';

// TODO 1: read the port from the PORT environment variable, default 3000.
// Hint: Number(process.env.PORT ?? 3000)
// Why: the cloud platform decides the port, so it must not be hard-coded.
const port = 3000;

async function main(): Promise<void> {
  // TODO 2: make sure the bookings table exists before accepting requests.
  // Hint: call initDb() from ./db — it returns a Promise, so use `await`.
  await initDb();

  //
  // TODO 3: start the HTTP server.
  // Hint: app.listen(port, () => console.log(`Booking API listening on port ${port}`));
  app.listen(port, () => console.log(`Booking API listening on port ${port}`));
}

// TODO 4: if startup fails (e.g. database unreachable), log the error and exit with code 1.
// Hint: main().catch((err) => { console.error(err); process.exit(1); });
// Why: Docker / the cloud platform / CI only see the EXIT CODE.
//      0 = success, anything else = failure -> it can restart the app or alert someone.
main().catch((err) => {
  console.error(err);
  process.exit(1);
});

// NOTE: `npm run lint` will complain that `app` and `initDb` are unused
// until you finish TODO 2 and 3. That's ESLint doing its job.
