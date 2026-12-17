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

Login, the content-library forms, the builder, approvals and level-ups come in slices 2–6 (see the spec's build plan).
Until slice 2 adds Discord login, **don't expose the app to the internet**; run it locally.

## Run it locally

Needs Node 22.6 or newer.

```sh
npm install
cp .env.example .env          # defaults are fine for local use
npm run test:rules            # rules engine tests, no database needed
npm run db:generate           # creates ./drizzle migrations from the schema (commit this folder)
npm run db:migrate            # creates ./data/ledger.db
npm run seed                  # SRD content + one sample character
npm run dev                   # http://localhost:5173
```

`npm run seed` downloads the SRD JSON from GitHub. If 5e-database has moved its files, set `SRD_BASE_URL` in `.env` to
the raw folder that holds `5e-SRD-Spells.json`. Re-running the seed updates SRD rows and never touches your own entries
or characters. Use `npm run seed:no-sample` to skip the sample character.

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

1. Point a DNS name at the VPS, then set `DOMAIN` and the other values in `.env`.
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
