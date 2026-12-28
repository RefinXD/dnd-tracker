# 2024 rules and party import: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the app to the 2024 rules and bring in the party's existing characters as drafts the DM accepts.

**Architecture:** The pure rules module gets a version 2 build document and 2024 checks. Library entries say what they grant. An import script loads a private JSON file into change requests of kind `import`, and a DM-only page compares, allows and accepts them.

**Tech Stack:** SvelteKit 3, Svelte 5, Drizzle, better-sqlite3, `node --test`.

**Spec:** [2024 rules and import design](../specs/2026-12-28-2024-rules-and-import-design.md)

## Global constraints

- 2024 rules only. Class tables follow the published SRD 5.2.1 text; the open JSON has errors in the druid, wizard and rogue data.
- `src/lib/rules/*`, `src/lib/library/fields.ts`, `src/lib/server/library/core.ts` and `src/lib/server/party/core.ts` stay free of SvelteKit and the database, with relative `.ts` imports.
- Nothing from `characters/` in git, the Docker image, code, tests or commit messages.
- Tests and checks run on copies of the database, never on `data/ledger.db`.
- A missing choice has `missing: true`. It never counts as a rule problem.

## Review focus

1. A skill two sources offer (class list and background): it must not use up a pick, or block a legal set.
2. A final score whose +1 is unknown: numbers stay as on the sheet, and it's listed to settle.
3. Running the import twice, or after accepting: no duplicates, and accepted characters unchanged.
4. An "allow" for a problem that later changes: it must stop applying.
5. A player opening a draft by its address, or posting to it: not found.

## Task 1: Rules module

**Files:** `src/lib/rules/{types,data,calc,check}.ts`, `rules.test.ts`, `effects.test.ts`

**Produces:**
- `Build` version 2: `speciesId, lineageId?, backgroundId, backgroundBonuses, bonusesIncluded?, classes, feats: FeatPick[], skills, expertise, options: OptionPick[], spells: SpellPick[], allowed?: Allowed[]`
- `FeatPick { featId, from: 'background'|'species'|'level'|'fighting-style', classId?, classLevel?, asi?, spellList? }`
- `SpellPick { spellId, classId?, grantedBy?, prepared? }`, exactly one of `classId` and `grantedBy`
- `Issue { code, message, path?, severity?, missing?, allowed? }`; `problems(issues)` and `toSettle(issues)`
- `grantedSpells(b, lookup): { spellId, by, classId? }[]`

- [x] Rewrite the tests for 2024: background bonuses and older backgrounds, origin feats, subclass at 3, feat kinds and repeats, caps, cantrip and prepared counts, spellbook size, half casters from level 1 and rounding up, skill matching, expertise, masteries and invocations, Alert, Jack of All Trades, Magician, unarmored AC and speed, allowed problems. Run `npm run test:rules`: they fail.
- [x] Implement. Skills and expertise use one bipartite matching function over pick slots.
- [x] `npm run test:rules` passes.

## Task 2: Library, database and seed

**Files:** `src/lib/library/*`, `src/lib/server/library/*`, `src/lib/server/db/schema.ts`, `drizzle/0003_*`, `scripts/{migrate,seed,srd-2024}.ts`, library routes

**Consumes:** the `Entry` fields from Task 1. **Produces:** `change_requests.imported` (JSON) and request kind `import`.

- [x] Library tests first: species and lineage forms, background picks, feat kind, spell lists by name, round trip through the form. They fail, then pass.
- [x] Migration: rename types, set the ruleset, drop old switches, remove the version 1 sample, add the column. `scripts/migrate.ts` first copies a 2014 database to `ledger-before-2024.db` beside it.
- [x] Seed: 2024 data, checked spell ids, removal of SRD entries that no longer exist, stopping if one is in use.
- [x] Run migrate and seed on a scratch copy: expected counts are 12 classes, 12 subclasses, 9 species, 24 lineages, 4 backgrounds, 17 feats, 339 spells.

## Task 3: Drafts

**Files:** `src/lib/server/party/{core,store}.ts`, `party.test.ts`, `src/lib/server/describe-build.ts`, `src/lib/characters/Sheet.svelte`, `src/routes/characters/[id]/{+page,import/+page}.*`, home page, `scripts/import-characters.ts`

**Produces:** `compareNumbers(theirs, sheet): Difference[]`, `openItems(build, sheet, lookup, theirs)`, `acceptDraft`, `allow`, `disallow`, `setOwner`

- [x] Tests first for `compareNumbers`, allowing a difference, and when a draft can be accepted. They fail, then pass.
- [x] Draft page: sheet, differences, to settle, rule problems with "Allow, because…", accept with an owner. DM only.
- [x] Home page lists drafts for the DM only. The character page shows open items and an owner picker for the DM.
- [x] Import script: adds missing entries, reuses an entry with the same type and name, updates open drafts, skips accepted ones.

## Task 4: The party file

- [x] Write `characters/import.json` from the PDFs with a scratch script, leaving out anything the PDF doesn't show.
- [x] Import into a scratch database. Every number matches its PDF, or shows as a difference.

## Task 5: Prove it and document it

- [x] Run the flow in the production build on a scratch copy as DM and as a player, then look at it in a browser on desktop and phone sizes.
- [x] Check git and the Docker context for `characters/`.
- [x] Update SPEC and README. `npm test`, `npm run check` and `npm run build` pass. Commit.
