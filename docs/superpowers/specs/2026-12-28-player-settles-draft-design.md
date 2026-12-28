# Players settle their own drafts: design

2026-12-28. Adds to the [2024 rules and party import](2026-12-28-2024-rules-and-import-design.md). Approved by the DM.

## Why

Imported characters have open points that only their player can answer. The player fills them in, and the DM reviews the
result before it becomes the character's build.

## Approaches

| Option | Trade-off |
| --- | --- |
| **A form with only the open points (picked)** | Works now; its send, return and review steps are reused by the builder |
| Wait for the character builder | No extra form, but the party stays incomplete until then |

## How it works

1. The DM picks a player on a draft and chooses **Send to player**. Only the DM and that player can see the draft. The DM
   can take it back.
2. The player's page shows the sheet and a form with only what needs an answer: background bonuses, origin feat and its
   spells or skills, subclass, skills, cantrips, prepared spells and spellbook. A broken rule opens its field too: the
   starting scores, or the extra feat. Lists offer legal options only. What the import already knew can't be changed.
3. The player can save and come back. They send it to the DM with an optional note. If something is still open or broken,
   the app says so and asks before sending. While the DM has it, the player can't edit.
4. The DM sees every changed choice and number, before and after, and the player's note. They accept it, or return it with
   a note.

## Rules

- This replaces "players never see drafts": the assigned player sees their own.
- The comparison with D&D Beyond uses the build as imported, so an answer never counts as a difference.
- An accepted build is the one the DM looked at: if it changed since the page loaded, they are asked to look again.
- Importing again leaves a draft alone once it has been sent to a player.
- Armor class follows the player's answers when the calculation agreed with the imported sheet.
- If a player is removed, their draft goes back to the DM with the answers kept.

## Data

No migration. The request's existing states are used: `draft`, `submitted`, `returned`, `approved`. A `draft` or
`returned` request with an owner is with the player. `change_requests.imported` also keeps the build as it was first sent
and the player's note.

## Not included

Changing choices that aren't open, open points on characters already accepted, and choices nobody in the party is missing
(lineage, fighting style, weapon masteries). The builder covers these.

## Tasks

- [x] `src/lib/rules/check.ts`: share skill slots, spell counts and bonus splits with the form.
- [x] `src/lib/server/party/settle.ts` with tests: `openPoints`, `applyAnswers`, `buildChanges`.
- [x] `store.ts`: `sendToPlayer`, `takeBack`, `saveAnswers`, `submitDraft`, `returnDraft`; `acceptDraft` checks the version.
- [x] Character page and home page for the player and the DM.
- [x] Full flow in the built app, SPEC and README.
