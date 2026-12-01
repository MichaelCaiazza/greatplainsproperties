# Deploying Great Plains Properties (Cloudflare Worker + D1, Sign in with Google / Microsoft)

Same playbook as Signal. About 15 minutes, free. Everything is clicks in the Cloudflare dashboard; no terminal needed.

```
Browser ──► Worker "greatplainsproperties" (worker.js)
            ├─ /auth/* → Sign in with Google or Microsoft; only emails in ALLOWED_EMAILS get in
            ├─ /api/*  → D1 database "greatplainsproperties", every record keyed by the signed-in email;
            │            RentCast lookups; Workers AI for the ✦ features
            └─ /*      → the app, built into ./dist
```

The code is in GitHub at **MichaelCaiazza/GreatPlainsProperties**. Every push to `main` builds and deploys.

## 1. D1 database
Workers & Pages › D1 › **Create** › name it `greatplainsproperties`.
Open its **Console** and run these four statements **one at a time** (the console rejects comments and multiple statements):

```
CREATE TABLE IF NOT EXISTS records (user_email TEXT NOT NULL, col TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_email, col, id));
```
```
CREATE INDEX IF NOT EXISTS idx_records_since ON records (user_email, updated_at);
```
```
CREATE TABLE IF NOT EXISTS server_kv (user_email TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (user_email, key));
```
Check: `SELECT name FROM sqlite_master WHERE name IN ('records','idx_records_since','server_kv');` shows three rows.

**Settings** › copy the **Database ID** › in GitHub open `wrangler.toml` › ✏️ edit › paste it in place of
`PASTE-YOUR-DATABASE-ID-HERE` › **Commit changes** to `main`.

## 2. Worker
Workers & Pages › **Create** › **Import a repository** (the Workers side, not Pages) › pick **GreatPlainsProperties**.
- **Project name:** `greatplainsproperties` (must match `name` in `wrangler.toml`)
- **Build command:** leave empty, or `npm run build`; either works, `wrangler.toml` runs the build itself
- **Deploy command:** `npx wrangler deploy`

Deploy. You get `https://greatplainsproperties.<you>.workers.dev`. That's `<address>` below.
If a build fails, send the build log to be fixed.

## 3. Secrets
Workers & Pages › **greatplainsproperties** › Settings › **Variables and Secrets** › **Add**, type **Secret**, one at a time:

| Name | Value |
|---|---|
| `TOKEN_KEY` | Any long random text, 40+ characters. Signs your sign-in and encrypts a saved RentCast key. A new one, not Signal's. If you ever change it, sign in again and re-enter the RentCast key. |
| `GOOGLE_CLIENT_SECRET` | Signal's Google client secret (Google Auth Platform › Clients › Signal). Same app, same secret. |
| `MS_CLIENT_SECRET` | Signal's Microsoft client secret value. Optional: only for Sign in with Microsoft. If you don't have the value any more, make a new one in Entra (Certificates & secrets) and update it in Signal too. |
| `RENTCAST_KEY` | Optional: your RentCast API key from app.rentcast.io › API. Or skip it and paste the key in the app under Settings › Connections. |

Secrets survive every deploy.

## 4. Sign-in: add this site to Signal's sign-in apps
`wrangler.toml` already holds Signal's Google and Microsoft client IDs. Each just needs this site's callback address:

- **Google:** console.cloud.google.com › project **Signal** › Google Auth Platform › **Clients** › Signal › **Authorized redirect URIs** › **Add URI** › `https://<address>/auth/google/callback` › Save.
- **Microsoft:** entra.microsoft.com › App registrations › **Signal** › Authentication › Web › **Add URI** › `https://<address>/auth/microsoft/callback` › Save.

Google's sign-in screen will say "Signal" because it's Signal's app; that's expected.
(To show "Great Plains Properties" there instead, make a separate Google client and put its ID in `wrangler.toml`.)

**Who may sign in:** `ALLOWED_EMAILS` in `wrangler.toml` (as shipped: `mike.caiazza13@gmail.com, m.caiazza@outlook.com`).
Anyone else is turned away. `BLOCKED_EMAILS` shuts named people out. Both are checked on every request.

## 5. Verify
Private window › `https://<address>/` › **Sign in with Google** › the app opens and the tour starts.
- `/api/whoami` returns `{"email":"…","rows":0}`; signed out it returns 401.
- The sidebar foot reads **Saved · your@email**.
- Settings › Connections: RentCast **Connected** (or paste the key there), AI **On**, and **Test** answers.
- Add a lead with a real address › **Look up** › the four strategies fill in.

## 6. Install on your phone
iPhone: **Safari** › Share › Add to Home Screen. Android: Chrome › ⋮ › **Install app**.
The icon is the GPP key on a green tile. Sign in with the same email on every device.

## 7. Updating
Change code, push to `main`. Cloudflare rebuilds and redeploys in about a minute. Data lives in D1 and isn't touched.
Only edit `wrangler.toml` to keep the Database ID, the sign-in IDs and the email list in it.

## From a terminal instead (optional)
```
npm install && npx wrangler login
npx wrangler d1 create greatplainsproperties          # paste the id into wrangler.toml
npx wrangler d1 execute greatplainsproperties --remote --file=schema.sql
npx wrangler secret put TOKEN_KEY                      # and GOOGLE_CLIENT_SECRET, MS_CLIENT_SECRET, RENTCAST_KEY
npm run deploy
```

## Moving deals over from the old DealDesk
Not automatic yet. DealDesk's export is a different shape; an importer is a good next step.
