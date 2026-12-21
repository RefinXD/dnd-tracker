# Party ledger

A self-hosted character platform for a 2014 5e campaign. It's the source of truth for every player character's build:
it checks choices against the rules, calculates the core numbers, and (from slice 5) routes every build change through
DM approval, then produces a checklist for updating the D&D Beyond sheet so the VTT stays in sync.

The full spec is in the "Campaign character platform spec" doc.

## What's in slice 1

| Part | Where |
| --- | --- |
| Rules engine: checker + calculator, 16 tests | `src/lib/rules/` |
| Database schema (all tables for v1) | `src/lib/server/db/schema.ts` |
| SRD 5.1 seed from the open 5e-database JSON | `scripts/seed.ts` |
| Party list and read-only character sheet | `src/routes/` |
| Docker Compose: app, Caddy (HTTPS), nightly backups, Cloudflare Tunnel profile | `docker-compose.yml` |

## What's in slice 2

| Part | Where |
| --- | --- |
| Discord login (OAuth2, `identify` scope only), invite-only | `src/routes/auth/`, `src/lib/server/auth/` |
| Login rules (DM bootstrap, invites, returning players), 14 tests | `src/lib/server/auth/core.ts`, `auth.test.ts` |
| Sessions: HTTP-only, SameSite=Lax cookie, 30 days, server-side table | `src/lib/server/auth/store.ts`, `src/hooks.server.ts` |
| Every page needs sign-in; `/admin` is DM-only | `src/hooks.server.ts` |
| DM's Players page: create one-time invite links, revoke them, remove players | `src/routes/admin/` |

The content-library forms, the builder, approvals and level-ups come in slices 3–6 (see the spec's build plan).

## Run it locally

Needs Node 22.6 or newer.

```sh
npm install
cp .env.example .env          # then fill in the Discord values (next section)
npm test                      # rules engine + login rules tests, no database needed
npm run db:generate           # creates ./drizzle migrations from the schema (commit this folder)
npm run db:migrate            # creates ./data/ledger.db
npm run seed                  # SRD content + one sample character
npm run dev                   # http://localhost:5173
```

Open the app, choose **Sign in with Discord**, and sign in with the account in `DM_DISCORD_ID`: it becomes the DM.

`npm run seed` downloads the SRD JSON from GitHub. If 5e-database has moved its files, set `SRD_BASE_URL` in `.env` to
the raw folder that holds `5e-SRD-Spells.json`. Re-running the seed updates SRD rows and never touches your own entries
or characters. Use `npm run seed:no-sample` to skip the sample character.

## Set up Discord login

1. Go to https://discord.com/developers/applications and choose **New Application** (any name, such as "Party ledger").
2. Open **OAuth2**. Copy the **Client ID** into `DISCORD_CLIENT_ID`, then **Reset Secret** and copy it into
   `DISCORD_CLIENT_SECRET`. Keep the secret out of git and chat; `.env` is already in `.gitignore`.
3. Under **Redirects**, add every address you'll sign in from, each ending in `/auth/discord/callback`:
   - local: `http://localhost:5173/auth/discord/callback`
   - VPS: `https://YOUR_DOMAIN/auth/discord/callback` (the same domain as `DOMAIN` in `.env`)

   Discord needs an exact match, so open the app at the same address (for example `localhost`, not `127.0.0.1`).
4. In Discord itself, turn on **User Settings > Advanced > Developer Mode**, right-click your own name and choose
   **Copy User ID**. Put that number in `DM_DISCORD_ID`.
5. Set `SESSION_SECRET` to a long random string. This works anywhere Node is installed, PowerShell included:
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
6. Restart the app. The login page lists any value that's still missing.

No bot, no server permissions and no other scopes are needed.

### Inviting players

Open **Players** in the header (DM only) and choose **Create invite link**. Send the link to one player privately. When
they open it and sign in with Discord, that Discord account joins as a player and the link stops working. Links expire
after 7 days, and unused ones can be revoked on the same page. **Remove** signs a player out and deletes their account;
their characters stay in the party without an owner, and a new invite lets them back in.

### How login is kept safe

- The cookie holds a random 256-bit token. The `sessions` and `invites` tables only hold an HMAC of each token, keyed
  with `SESSION_SECRET`, so a copied database (or backup) can't be used to sign in or redeem an invite.
- The OAuth `state` value is checked against a short-lived cookie, so a sign-in can't be started from another site.
- The Discord access token is only used to read your user ID and name, then revoked straight away.
- Sign-out is a POST, covered by SvelteKit's built-in origin check.

## How the rules engine works

- A character's build is one JSON document (`Build` in `src/lib/rules/types.ts`). The database stores the last
  approved build and each proposed change; the rules read only the JSON, so rule changes never need a migration.
- `checkBuild(build, lookup)` returns issues. Errors block submission; warnings (for example a proficiency
  prerequisite the engine can't verify) go to the DM.
- `computeSheet(build, lookup)` returns modifiers, saves, skills, passives, initiative, HP, an AC hint, spell DC and
  attack per class, and spell slots (single-class, multiclass and Warlock pact slots).
- Content from outside the SRD is added as structured entries with a link to its wikidot page. A spell's `classes`
  list can include `class:subclass` (for example `fighter:eldritch-knight`) for subclass spell lists.

## Deploy (VPS now)

1. Point a DNS name at the VPS, then set `DOMAIN` and the other values in `.env`, and add
   `https://DOMAIN/auth/discord/callback` as a redirect in the Discord application.
2. `docker compose up -d --build`
3. Seed once: `docker compose exec app npx tsx scripts/seed.ts --no-sample`

Backups land in `./backups` nightly (newest 14 kept). Copy them off the machine as well.

## Move to the Raspberry Pi later

1. Build or pull the arm64 image (`docker buildx build --platform linux/arm64 ...`, or just build on the Pi).
2. Copy `.env` and the newest file from `./backups` to the Pi as `./data/ledger.db`.
3. Create a Cloudflare Tunnel that routes your hostname to `http://app:3000`, and put its `TUNNEL_TOKEN` in `.env`.
4. `docker compose --profile tunnel up -d app backup tunnel` (Caddy isn't needed behind the tunnel).

## Content and licensing

SRD 5.1 content comes from [5e-database](https://github.com/5e-bits/5e-database) and is used under the SRD's open
licence. No text from paid books is bundled. Other entries hold structured fields, a one-line summary in your own
words, and a link to the full rules.
