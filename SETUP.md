# Deploying Great Plains Properties (Cloudflare Worker + D1, Cloudflare Access sign-in)

Same playbook as DealDesk. About 15 minutes, free. Everything is clicks in the Cloudflare dashboard; no terminal needed.

```
Cloudflare Access ──► signs you in (email code), then passes the request on with a signed token
Browser ──► Access ──► Worker "greatplainsproperties" (worker.js)
            ├─ checks the Access token (worker/access.js); only emails in ALLOWED_EMAILS get in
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

## 1b. Photo storage (R2)
R2 Object Storage › **Create bucket** › name `greatplainsproperties-photos` › Create. (Free up to 10 GB.)
`wrangler.toml` already binds it as `PHOTOS`. The first photo read also accepts Meta's licence for the vision model
(`@cf/meta/llama-3.2-11b-vision-instruct`) automatically.

## 2. Worker
Workers & Pages › **Create** › **Import a repository** (the Workers side, not Pages) › pick **GreatPlainsProperties**.
- **Project name:** `greatplainsproperties` (must match `name` in `wrangler.toml`)
- **Build command:** leave empty, or `npm run build`; either works, `wrangler.toml` runs the build itself
- **Deploy command:** `npx wrangler deploy`

Deploy. You get `https://greatplainsproperties.<you>.workers.dev`. That's `<address>` below.
If a build fails, send the build log to be fixed.

## 3. Sign-in: Cloudflare Access
Like DealDesk, the app sits behind Cloudflare Access; there is no sign-in of its own.

1. Zero Trust › Access controls › **Policies** › **Add a policy**: name `Great Plains Properties - Michael`,
   action **Allow**, Include › **Emails** › your addresses (one rule each) › Save.
2. Workers & Pages › **greatplainsproperties** › **Access** › **Protect this Worker behind Access** ›
   scope **All traffic** › pick that policy › **Apply Access**.
3. On the same page, under **Application values**, copy the **AUD tag**, and the team name from the **JWKS** address
   (`https://<team>.cloudflareaccess.com/...`). Put them in `wrangler.toml` as `ACCESS_AUD` and `ACCESS_TEAM` and push.
   With them set, the Worker verifies every request's Access token rather than trusting a header.

Login method: Access's **One-time PIN** (a code to your email) works with no setup; add Google in Zero Trust ›
Integrations › Identity providers if you'd rather. Sessions last 24 hours. **Sign out** in the app ends the Access session.
**Who gets in:** the Access policy decides who can reach the site; `ALLOWED_EMAILS` in `wrangler.toml` is a second
check inside the app (`"*"` to leave it to Access). `BLOCKED_EMAILS` shuts named people out.

## 4. Secrets (optional)
Workers & Pages › **greatplainsproperties** › Settings › **Variables and Secrets** › **Add**, type **Secret**:

| Name | Value |
|---|---|
| `RENTCAST_KEY` | Your RentCast API key from app.rentcast.io › API. Or skip it and paste the key in the app under Settings › Connections. |
| `TOKEN_KEY` | Any long random text. If set, a RentCast key saved from the app is stored encrypted. |
| `GOOGLE_MAPS_KEY` | Optional. A Google Maps Platform API key with the **Street View Static API** enabled (restrict the key to that API). Adds a Street View photo of the house to the deal report; without it the report shows only the OpenStreetMap location map. Google's free monthly allowance covers normal use. |

## 5. Verify
Private window › `https://<address>/` › Cloudflare Access asks for your email › enter the code it sends › the app opens and the tour starts.
- `/api/whoami` returns `{"email":"…","rows":0}`.
- The sidebar foot reads **Saved · your@email**.
- Settings › Connections: RentCast **Connected** (or paste the key there), AI **On**, and **Test** answers.
- Add a lead with a real address › **Look up** › the four strategies fill in.

## 6. Install on your phone
iPhone: **Safari** › Share › Add to Home Screen. Android: Chrome › ⋮ › **Install app**.
The icon is the GPP key on a green tile. Sign in with the same email on every device.

## 7. Updating
Change code, push to `main`. Cloudflare rebuilds and redeploys in about a minute. Data lives in D1 and isn't touched.
Only edit `wrangler.toml` to keep the Database ID, the Access values and the email list in it.

## From a terminal instead (optional)
```
npm install && npx wrangler login
npx wrangler d1 create greatplainsproperties          # paste the id into wrangler.toml
npx wrangler d1 execute greatplainsproperties --remote --file=schema.sql
npx wrangler secret put RENTCAST_KEY                   # optional; TOKEN_KEY too
npm run deploy
```

## Moving deals over from the old DealDesk
Not automatic yet. DealDesk's export is a different shape; an importer is a good next step.
