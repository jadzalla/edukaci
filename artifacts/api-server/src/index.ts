/*
 * wa-sqlite WAL CONFIGURATION — environment-branched, wired from Stage 1
 *
 * Dev (Replit preview):   non-WAL fallback
 *   SharedArrayBuffer is blocked in Replit's iframe context.
 *   wa-sqlite falls back to single-threaded mode automatically.
 *
 * Production (Railway EU): WAL mode
 *   COOP/COEP headers active. App is top-level document.
 *   SharedArrayBuffer available. Full WAL performance.
 *
 * Capacitor/Android:      WAL mode
 *   Android WebView grants SharedArrayBuffer by default.
 *
 * Branch via: process.env.NODE_ENV
 * Do not revisit this configuration in later stages.
 */

import app from "./app";
import { logger } from "./lib/logger";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});
