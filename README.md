# Party ledger

A self-hosted character platform for a 5e campaign that uses the 2024 rules. It's the source of truth for every player character's build:
it checks choices against the rules, calculates the core numbers, and (from slice 6) routes every build change through
DM approval, then produces a checklist for updating the D&D Beyond sheet so the VTT stays in sync.

The full spec is in [SPEC.md](SPEC.md).

## What's in slice 1

| Part | Where |
| --- | --- |
| Rules engine: checker + calculator | `src/lib/rules/` |
| Database schema (all tables for v1) | `src/lib/server/db/schema.ts` |
| SRD seed from the open 5e-database JSON | `scripts/seed.ts` |
| Party list and read-only character sheet | `src/routes/` |
| Docker Compose: app, Caddy (HTTPS), nightly backups, Cloudflare Tunnel profile | `docker-compose.yml` |

## What's in slice 2

| Part | Where |
| --- | --- |
| Username and password sign-in, invite-only | `src/routes/login/`, `src/routes/invite/`, `src/lib/server/auth/` |
| Login rules (passwords, invites, wrong-guess limit), 13 tests | `src/lib/server/auth/core.ts`, `auth.test.ts` |
| Sessions: HTTP-only, SameSite=Lax cookie, 30 days, server-side table | `src/lib/server/auth/store.ts`, `src/hooks.server.ts` |
| Every page needs sign-in; `/admin` is DM-only | `src/hooks.server.ts` |
| DM's Players page: invite links, password reset links, remove players | `src/routes/admin/`, `src/routes/reset/` |
| DM account from the command line | `scripts/create-dm.ts` |

## What's in slice 3

| Part | Where |
| --- | --- |
| Library: search, filters, entry pages | `src/routes/library/` |
| Add and edit form, with the fields each type needs | `src/lib/library/` |
| Player suggestions: the DM approves them, or declines with a note | `src/routes/library/[id]/` |
| Form checks, permissions and "in use" checks, 17 tests | `src/lib/server/library/core.ts`, `library.test.ts` |
| Entry bonuses (AC, saves, skills, speed and so on) on the sheet | `src/lib/rules/calc.ts`, `effects.test.ts` |
| SRD classes, class features, equipment and magic items | `scripts/seed.ts` |

Updating from slice 2: run `npm run db:migrate`, then `npm run seed:no-sample`. A reseed resets the rules and text of SRD
entries, and keeps their summary, link and homebrew tick. Your own entries aren't touched.

## What's in slice 4

| Part | Where |
| --- | --- |
| 2024 rules: backgrounds, origin feats, prepared spells, weapon masteries and so on, 46 tests | `src/lib/rules/` |
| SRD 5.2 content, with what each entry gives | `scripts/seed.ts`, `scripts/srd-2024.ts` |
| Import of existing characters as drafts | `scripts/import-characters.ts` |
| Draft review, allowed exceptions and players, 9 tests | `src/lib/server/party/`, `src/routes/characters/[id]/` |
| Players fill in the open points of their draft, 17 tests | `src/lib/server/party/settle.ts`, `src/lib/characters/SettleForm.svelte` |

### Updating from slice 3

1. Stop the app, then run `npm run db:migrate`. It copies the database to `ledger-before-2024.db` beside it first. It
   stops without changing anything if a real character was made with the 2014 rules.
2. Run `npm run seed:no-sample`. This replaces the 2014 SRD entries. It stops if one of your own entries or characters
   still uses one of them, and names it.
3. If you have a `characters/import.json`, run `npm run import-characters`. The drafts are on the home page, for the DM
   only. The `characters/` folder holds player data: git and the Docker image leave it out.

To go back, stop the app, put the copy in place of `ledger.db` (delete `ledger.db-wal` and `ledger.db-shm` if they
exist) and check out the older code.

### Finishing an imported character

1. On **Players**, make an invite for the character. The player gets the draft as soon as they join. Only you and they can
   see it.
2. If they already have an account, open the draft from the home page, pick the player and choose **Send to player**.
   Players without a character are also listed at the top of your home page.
3. The player fills in what's open and sends it back, with a note if they like. **Take it back** ends that early and keeps
   what they saved.
4. Review what they changed, then accept it or return it with a note.

The choices come from the library, which starts with SRD content only. For anything else, such as a subclass from the
Player's Handbook, add the entry first, or let the player suggest it.

The builder, approvals and level-ups come in slices 5–7 (see the spec's build plan).

## Run it locally

Needs Node 22.17 or newer.

```sh
npm install
cp .env.example .env          # then set SESSION_SECRET (see "Sign-in" below)
npm test                      # all unit tests, no database needed
npm run db:generate           # creates ./drizzle migrations from the schema (commit this folder)
npm run db:migrate            # creates ./data/ledger.db
npm run seed                  # SRD content + one sample character
npm run create-dm -- --name "Your username"   # asks for your password
npm run dev                   # http://localhost:5173
```

Open the app and sign in with the username and password you gave `create-dm`.

`npm run seed` downloads the SRD JSON from GitHub. If 5e-database has moved its files, set `SRD_BASE_URL` in `.env` to
the raw folder that holds `5e-SRD-Spells.json`. Re-running the seed updates SRD rows and never touches your own entries
or characters. Use `npm run seed:no-sample` to skip the sample character.

Spells have traits (Damage, Healing, Support, Control, Utility, Summoning) and damage types, which the filters use. They
are in `scripts/spell-tags.ts`, and the seed writes them for SRD spells. When updating an existing database, run
`npm run tag-spells` once: it fills in every spell that has none, your own included, and changes nothing else.

## Sign-in

1. Set `SESSION_SECRET` in `.env` to a long random string. This works anywhere Node is installed, PowerShell included:
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
2. Create your DM account: `npm run create-dm -- --name "Your username"`. It asks for the
   password twice without showing it. Run it again with the same username any time to set a new DM password.
3. Restart the app. The login page lists any setting that's still missing.

No email service is needed: invites and password resets are links you send to players yourself.

### Inviting players

Open **Players** in the header (DM only), pick the character the invite is for, if there is one, and choose **Create
invite link**. Send the link to one player privately. On that page they choose a username and password, and the link stops
working. Their home page then shows what to do next, until their character is accepted. Links expire after 7 days, and unused
ones can be revoked on the same page.

### Forgotten passwords

On **Players**, choose **Reset password** next to the player and send them the link. It works once, for 24 hours. Setting
a new password signs them out everywhere else. Making a new link cancels the old one.

### Removing a player

**Remove** signs a player out and deletes their account. Their characters stay in the party without an owner, and a new
invite lets them back in.

### How login is kept safe

- Passwords are hashed with scrypt (built into Node, so there's no native package to build) at a setting OWASP
  recommends, each with its own salt. A hash made with an older setting is upgraded when its owner next signs in.
- After 5 wrong passwords for one username, or 20 from one address, sign-in pauses for 15 minutes. Behind Caddy the app
  reads the visitor's address from `X-Forwarded-For` (set in `docker-compose.yml`); behind Cloudflare Tunnel, set
  `ADDRESS_HEADER=CF-Connecting-IP` in `.env`.
- The cookie holds a random 256-bit token. The `sessions`, `invites` and `password_resets` tables only hold an HMAC of
  each token, keyed with `SESSION_SECRET`, so a copied database (or backup) can't be used to sign in or open a link.
- A wrong username and a wrong password get the same message and take about the same time, so the login form doesn't
  reveal who has an account.
- Sign-in, sign-up and sign-out are form posts covered by SvelteKit's built-in origin check.

## How the rules engine works

- A character's build is one JSON document (`Build` in `src/lib/rules/types.ts`). The database stores the last
  approved build and each proposed change; the rules read only the JSON, so rule changes never need a migration.
- `checkBuild(build, lookup)` returns issues. `problems()` picks out the broken rules, and `toSettle()` the choices
  nobody has made yet. Warnings (for example a proficiency prerequisite the engine can't verify) go to the DM.
- The DM can allow a broken rule on one character. That is stored in the build with the exact message, so it lapses as
  soon as the problem changes.
- `computeSheet(build, lookup)` returns modifiers, saves, skills, passives, initiative, HP, an AC hint, spell DC and
  attack per class, and spell slots (single-class, multiclass and Warlock pact slots).
- Content from outside the SRD is added as structured entries with a link to its wikidot page. A spell's `classes`
  list can include `class:subclass` (for example `fighter:eldritch-knight`) for subclass spell lists.

## Share it from your own PC (Tailscale Funnel)

Gives players a public HTTPS address without a server or router changes. The app is online only while the PC is awake and
the app is running. Don't share `npm run dev` this way: it's for development only.

1. Create `.env.funnel` with your own address (`tailscale status` shows the machine's name). It's read after `.env`:

   ```sh
   ORIGIN=https://your-pc.your-tailnet.ts.net
   HOST=127.0.0.1
   PORT=3000
   ADDRESS_HEADER=X-Forwarded-For
   XFF_DEPTH=1
   ```

2. `npm run build`, once and after each update.
3. `npm run share` starts the app and the funnel together. The first time, Tailscale links to a page where you allow
   Funnel. Ctrl+C stops both.

To run them separately, use `npm run start:funnel` for the app and `tailscale funnel --bg 3000` for the funnel. That
funnel stays on until you run `tailscale funnel reset`, which you also need to do before `npm run share` can open its own.

Make invite links on the public address: links use the address you're on. The nightly backups in Docker don't cover this,
so set up your own:

### Backups without Docker

`npm run backup` copies the database to `./backups`, also while the app runs. It checks the copy, keeps one per day and
the newest 14, and notes each run in `backups/backup.log`. Run it daily from Windows Task Scheduler or cron, in the
project folder. The copies hold player data, and they're on the same PC: copy them somewhere else too.

To restore one, stop the app, rename `data/ledger.db` to keep it, delete `data/ledger.db-wal` and `data/ledger.db-shm`
if they exist, copy the backup to `data/ledger.db` and start the app.

## Deploy (VPS now)

1. Point a DNS name at the VPS, then set `DOMAIN` and the other values in `.env`.
2. `docker compose up -d --build`
3. Seed once: `docker compose exec app npx tsx scripts/seed.ts --no-sample`
4. Create your DM account: `docker compose exec app npx tsx scripts/create-dm.ts --name "Your username"`

Backups land in `./backups` nightly (newest 14 kept). Copy them off the machine as well.

## Move to the Raspberry Pi later

1. Build or pull the arm64 image (`docker buildx build --platform linux/arm64 ...`, or just build on the Pi).
2. Copy `.env` and the newest file from `./backups` to the Pi as `./data/ledger.db`.
3. Create a Cloudflare Tunnel that routes your hostname to `http://app:3000`, and put its `TUNNEL_TOKEN` in `.env`.
4. `docker compose --profile tunnel up -d app backup tunnel` (Caddy isn't needed behind the tunnel).

## Content and licensing

This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available
at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International
License, available at https://creativecommons.org/licenses/by/4.0/legalcode. The text is loaded from
[5e-database](https://github.com/5e-bits/5e-database), with small typing errors corrected. No text from paid books is bundled. Other entries hold structured fields, a one-line summary in your own
words, and a link to the full rules.
