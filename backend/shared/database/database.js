import "dotenv/config";
import pg from "pg";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL is missing. Check your backend/.env file."
  );
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 3,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000,
});

// PostgreSQL can drop an idle connection without an in-flight query.
// Handling this event prevents an unhandled EventEmitter error from crashing
// the entire local Products server (which otherwise surfaces as Vite HTTP 502).
pool.on("error", (error) => {
  console.error("An idle PostgreSQL connection failed:", error?.code || "connection_closed");
});
