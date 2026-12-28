# Content Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the party browse the content library, the DM manage it, and players suggest entries.

**Architecture:** Pure entry rules (form parsing, permissions, use checks) in `src/lib/server/library/core.ts`, Drizzle queries in
`store.ts` beside it, field lists shared with the form in `src/lib/library/fields.ts`. Pages are server-rendered; filters are query parameters.

**Tech Stack:** SvelteKit 3, Svelte 5, Drizzle on SQLite, `node:test`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-28-content-library-design.md`

## Global Constraints

- Full text is stored for SRD entries only. SRD rules fields are never editable in the app.
- Every write checks the role on the server; hidden buttons are not a permission check.
- Code under `src/lib/rules` stays pure and runs under `node --test`.

## Review Focus

- A link such as `javascript:...` in the wikidot field must be refused (core test).
- A crafted post from a player that sets the homebrew tick or edits an approved entry must have no effect (core and app test).
- `%` and `_` typed in the search box must be matched literally (app test).
- A reseed must keep the DM's summary, link and homebrew tick (app test).
- An entry used only by a pending change request must not be deletable (core test).

## Tasks

### Task 1: Entry bonuses in the calculator
**Files:** `src/lib/rules/{types,calc,check}.ts`, test `src/lib/rules/effects.test.ts`
**Produces:** `Entry.effects` gains `ac, initiative, hpPerLevel, speed: number`, `saves: Partial<Scores>`, `skills: Record<string, number>`,
`passive`, `saveProficiencies: Ability[]`, `skillProficiencies: string[]`; `Entry.speed` (race base speed); `Sheet.speed?: number`;
`entryEffects(b, lookup): Effects[]`; `skillProficiencies(b, lookup): Set<string>`.
- [x] Failing tests: each bonus reaches the sheet; a skill granted by a background allows expertise; racial ability bonuses are not counted twice
- [x] Implement, run `npm run test:rules`, commit

### Task 2: Entry rules and database code
**Files:** `src/lib/library/fields.ts`, `src/lib/server/library/{core,store}.ts`, `schema.ts` (`dmNote`, status `declined`, new data fields),
migration 0002, test `src/lib/server/library/library.test.ts`
**Produces:** `parseEntry(type, form, ctx)`, `toValues(row)`, `canSee`, `canEdit`, `entryIdsIn(build)`, `likePattern(q)`, `newEntryId(name)`;
store functions `searchEntries, getEntry, saveNew, saveEdit, approve, decline, removeEntry, suggestionsFor, usesOf`
- [x] Failing tests for parsing per type, link safety, permissions, use checks, search escaping; implement; commit

### Task 3: Seed
**Files:** `scripts/seed.ts`
- [x] Classes (plain id), features (`feature-`), equipment (`item-`), magic items (`magic-item-`); race speed and granted skills; `shield` stays the spell; commit

### Task 4: Pages
**Files:** `src/routes/library/{+page,new/+page,[id]/+page,[id]/edit/+page}.{svelte,server.ts}`, `src/lib/library/EntryForm.svelte`, nav link, speed on the sheet
- [x] Browse, filters, paging, detail, form, suggest, approve, decline, delete; README and SPEC; commit

### Task 5: Verify
- [x] Tests, type check, build, then the app as DM and as player on a scratch database, including a reseed
