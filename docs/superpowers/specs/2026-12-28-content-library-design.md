# Slice 3: content library

Approved 2026-12-28. Builds on SPEC.md ("Content library").

## Why

D&D Beyond only offers non-SRD options if they are bought. The library gives the party one place to look options up,
and gives the rules engine the structured fields it needs for the character builder (slice 4).

## What people can do

- **Everyone signed in:** browse, search, filter (type, class, level, source) and open approved entries. SRD entries show
  full text; others show the DM's one-line summary and a wikidot link.
- **DM:** add, edit and delete entries; tick "homebrew in D&D Beyond"; approve a suggestion (after editing it if needed)
  or decline it with a note. An entry a character or change request uses can't be deleted.
- **Player:** suggest a new entry; edit or withdraw it while it isn't approved. Editing a declined one resubmits it.
  Only the DM and the player who made it can see a suggestion.
- **SRD entries:** rules fields and text are locked, because the seed overwrites them. The summary, link and homebrew
  tick stay editable and survive a reseed.

## Rules

- The form shows only the fields that fit the entry type. The server checks every field again.
- New entry types: `class` and `equipment`. Classes come only from the seed; their mechanics stay in `CLASSES`.
- Seeded equipment ids start with `item-` and magic items with `magic-item-` (the shield would otherwise replace the
  Shield spell). The seed stops if two entries share an id.
- The calculator adds bonuses from the race, subrace, background, feats and subclasses in a build: AC, initiative, HP per
  level, saves, skills, passives, extra skill or save proficiency, and speed.

## Not in this slice

Magic items affecting a sheet (a build can't hold them until slice 4), prerequisites beyond those in the spec, bulk import.

## Approaches

- **Server-rendered pages with filters in the address (chosen):** shareable, light on phones, no new dependency.
- **Load everything into the browser:** faster typing, but sends over 1,000 full-text entries to each phone.
- **SQLite full-text search:** better ranking, but needs sync triggers; name and summary search is enough at this size.
