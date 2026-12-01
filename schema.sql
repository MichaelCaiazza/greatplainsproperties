-- Great Plains Properties database (Cloudflare D1, named greatplainsproperties). Run each statement once in the
-- D1 Console (SETUP.md › 1), or all at once: npx wrangler d1 execute greatplainsproperties --remote --file=schema.sql
-- records: everything the app syncs, one row per record, keyed by the signed-in email. `deleted` rows are tombstones,
-- so other devices learn about a delete.
CREATE TABLE IF NOT EXISTS records (user_email TEXT NOT NULL, col TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_email, col, id));
CREATE INDEX IF NOT EXISTS idx_records_since ON records (user_email, updated_at);
-- server_kv: what never goes to the browser: the RentCast key (encrypted), this month's lookup count, cached lookups.
CREATE TABLE IF NOT EXISTS server_kv (user_email TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (user_email, key));
