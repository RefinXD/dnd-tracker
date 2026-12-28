# 2024 rules and party import: design

2026-12-28. Comes before the character builder in the build plan.

## Why

The campaign plays by the 2024 rules. All seven D&D Beyond exports cite the 2024 Player's Handbook, but the spec, the
rules module and the SRD content are for 2014. The party is already level 3, so the app also needs a way to take in
characters that were not built in it.

**Done means:** the seven characters are in the app with the same numbers as their D&D Beyond sheets, checked against the
2024 rules, and everything still undecided is listed on the character.

## Goals

- One ruleset, 2024, in the rules module, library, seed, sample character, SPEC and README.
- Species, backgrounds and feats from older books still work, as the 2024 rules allow.
- The seven characters imported at level 3. The DM reviews and accepts each one.
- Player data stays out of the public repo.

## Not in this slice

- Editing a build in the app. The builder is next, for any starting level.
- An upload page for PDFs, or any connection to D&D Beyond.
- The approval queue and the D&D Beyond checklist (slice 5).
- Gold, item tracking, and calculated effects of magic items.

**It would be a failure if** the import quietly guessed a choice, or changed a number without saying so.

## Approaches

**Ruleset**

| Option | Trade-off |
| --- | --- |
| **2024 only (picked by the DM)** | One set of rules to test. Replaces the 2014 SRD content |
| Both, set per character | Every rule, list and entry needs an edition. Nobody in the party plays 2014 |

**Import**

| Option | Trade-off |
| --- | --- |
| **One-time import from a private file (picked)** | Little code for a job that happens once. New players use the builder |
| Upload page that reads PDFs | Has to cope with every kind of sheet, for seven files |
| Retype them in the builder | Has to wait for the builder, and the players do the work |

## The 2024 rules

What changes from today's rules module:

| Rule | 2024 behaviour |
| --- | --- |
| Ability bonuses | From the background, not the species: +2/+1 or +1/+1/+1 among its three abilities |
| Origin feat | Each background gives one. A human picks another |
| Older backgrounds | No ability list or feat: the bonuses can go anywhere, and the player picks any origin feat |
| Older species | Their ability bonuses are ignored |
| Subclass | Level 3 for every class |
| Feats | Four kinds: origin, general (level 4+), fighting style (needs that feature), epic boon (level 19+). An Ability Score Improvement is a general feat. A feat repeats only if its entry says so |
| Score cap | 20, or 30 with an epic boon |
| Cantrips and prepared spells | Fixed counts per class and level. Always-prepared spells don't count towards them |
| Wizard spellbook | 6 spells at level 1 and 2 more per level, plus any a subclass adds |
| Paladin and ranger slots | Start at level 1. In a multiclass they count half their level, rounded up |
| Skills | The class's number from its list, plus the background's two, plus species, feat and subclass picks |
| Weapon masteries and invocations | Stored by name; the number is checked |

The checker finds whether the chosen skills can be shared out among the available picks, so nobody has to say which skill
came from where.

The calculator also needs these, because they show on the party's sheets:

- Alert adds the proficiency bonus to initiative.
- Jack of All Trades adds half proficiency to other skills.
- The druid's Magician option adds Wisdom to Arcana and Nature (at least +1).
- Monks and barbarians have their own unarmored AC, and faster movement at the levels their class table gives.

**House rules.** The DM can mark a rule problem on a character as allowed, with a short reason. It then shows as a note
instead of an error. This covers boons and extra feats without weakening the rule for everyone else.

## Library and data

- "Race" becomes "species" and "subrace" becomes "lineage", in the data and on screen.
- The seed loads the open 2024 data, labelled "SRD 5.2": 12 classes, 12 subclasses, 9 species, 4 backgrounds, 17 feats and
  339 spells, plus lineages, class features, equipment and magic items. The licence credit goes in the README and on SRD
  entry pages.
- Entries can now say what they grant: skill picks, a feat or feat pick, always-prepared spells by level, and ability
  options for backgrounds. The library form gets matching fields, so the DM can add subclasses with spell lists.
- The seed removes 2014 SRD entries. It never touches entries the DM made, and it stops if a character still uses an entry
  it would remove. Today the library has no DM entries or edits, and the only character is the sample.
- Before the switch, the app copies the database to `data/ledger-before-2024.db`.
- The custom origin switch goes away; 2024 backgrounds replace it.

**Entries added with the import.** Each has fields, a one-line summary in our own words and a wikidot link, never the
book's text:

| Entry | Type |
| --- | --- |
| Circle of the Stars | Subclass. Guidance and Guiding Bolt always prepared from level 3 |
| Variant Aasimar | Species |
| Folk Hero | Background from an older book |
| Custom Background | Background: any two skills, bonuses anywhere, any origin feat |
| Frostbite | Spell |
| Shape Water, Absorb Elements | Spells |

Circle of the Stars uses the 2024 version: http://dnd2024.wikidot.com/druid:circle-of-the-stars

## Import

1. The PDFs are read once, on this computer, into `characters/import.json`. The `characters/` folder is ignored by git and
   left out of the Docker image. No character details go into code, tests or commit messages.
2. `npm run import-characters` adds the entries above and one draft per character. Running it again updates drafts that
   haven't been accepted, and never touches accepted characters.
3. Each draft keeps the numbers from its PDF: scores, HP, AC, speed, initiative, saves, skills, passives, spell save DC,
   spell attack and slots.
4. The DM's home page lists the drafts. A draft page shows the character sheet and three lists:
   - **Different from D&D Beyond:** each number that doesn't match, with both values.
   - **To settle:** choices that aren't made yet, or that the PDF doesn't show.
   - **Rule problems:** what the checker found, each with "Allow, because…".
5. **Accept** makes it the character's approved build. The DM can accept with items still to settle; they stay listed on
   the character until the builder can fill them in. Different numbers and rule problems have to be resolved or allowed first.
   A missing choice is always "to settle", not a rule problem. Until it's settled, the sheet uses the final scores from
   the PDF, so an unknown +1 never changes a number.
6. The DM can assign an owner when accepting, or later. Until then, "No player yet" shows.

Gear goes into the character's equipment text, and personality, ideals, bonds and flaws into its notes. AC is stored as
confirmed from the sheet.

The open choices for each character are in `characters/open-choices.md`, which stays on this computer. A choice the DM
settles before the import goes straight into the import file.

## Permissions

Only the DM sees drafts, the import comparison and the "allow" control. Players see a character once it's accepted, as
they do now.

## Checks

- Unit tests for every rule in the table above, using made-up characters.
- The full flow in the running app on a copy of the database: switch, import, import again, accept, allow a rule, and
  confirm that a player can't open a draft.
- All seven characters compared with their PDFs, number by number.
- A check that no file from `characters/` is tracked by git or included in the Docker image.

## Left to the builder

File layout, how the build document's new version is shaped, wording of messages, and page layout within the current style.
