// Entry point: `npm start` runs `node dist/server.js` (this file, compiled).
// app.ts only BUILDS the app; this file STARTS it.
import { app } from './app';
import { initDb } from './db';

// The platform (Docker / cloud) decides the port, so it comes from the environment.
const port = Number(process.env.PORT ?? 3000);

async function main(): Promise<void> {
  // Create the table before accepting requests.
  await initDb();
  app.listen(port, () => console.log(`Booking API listening on port ${port}`));
}

// If startup fails (e.g. database unreachable), exit with code 1 so
// Docker / the cloud platform / CI see the failure (0 = success, anything else = failure).
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
