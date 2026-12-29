# Spell traits and side window: plan

**Spec:** [design](../specs/2026-12-29-spell-traits-and-side-window-design.md). Done in one session, in this order, tests first.

**Constraints:** no migration (traits live in the entry's JSON). `src/lib/builder` and `src/lib/library/spells.ts` stay
free of the server, so the character builder's page can use the same picker. The real database is never touched here.

| # | Piece | Files | Proof |
| --- | --- | --- | --- |
| 1 | `TRAITS`, `DAMAGE_TYPES`, `matchesSpell(option, filter)`, `traitLine(option)`; `Entry.traits`, `Entry.damageTypes`; both on `Option` | `library/spells.ts`, `rules/types.ts`, `builder/options.ts` | `spells.test.ts`, `options.test.ts` |
| 2 | The form reads and shows both; facts and list lines name them; library filters `trait` and `damage` | `library/core.ts`, `EntryForm.svelte`, `describe.ts`, `library/store.ts`, `routes/library` | `library.test.ts`, live |
| 3 | Tags for all 394; the seed writes them; `npm run tag-spells` fills spells that have none, and changes nothing else | `scripts/spell-tags.ts`, `seed.ts`, `tag-spells.ts` | `spell-tags.test.ts`, run on a copy |
| 4 | `SpellPicker.svelte` (tick boxes, or one choice for Magic Initiate) in `SettleForm` | `characters/` | live |
| 5 | `SpellPanel.svelte` with `EntryBody.svelte` shared with the entry's page | `library/`, `characters/[id]` | live, wide and phone |

## Review focus

1. Hiding a picked spell with a filter would drop it from the form post: picked spells are always in the list.
2. Enter in the search box must not send the form.
3. Back on a phone closes the side window and keeps unsaved ticks.
4. Two quick clicks: the window shows the last spell clicked.
5. `tag-spells` run twice, or after the DM changed a spell's traits, keeps the DM's traits.
