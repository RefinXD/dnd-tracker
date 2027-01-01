# Character builder: plan

> **To run it:** pstack's poteto mode. The lead reads `skills/poteto-mode/SKILL.md`, `docs/harness/claude-code.md` and
> `playbooks/feature.md` from the installed pstack plugin, then works box by box. This file is the checklist. Execution
> starts only when the DM says go.

**What changes:** players level up and change their accepted characters on one page that checks as they choose, and the
DM approves the result.

**Shape:** the rules module learns what feats and class options ask for. A new pure module, `src/lib/builder/`, turns a
build into sections of legal choices, applies one change at a time, and compares builds. The page runs it in the browser
and the server runs it again. Requests live in the existing `change_requests` table, handled by a new `requests.ts`
beside the import drafts. No new dependencies.

**Design:** [Character builder design](../specs/2026-12-29-character-builder-design.md), approved by the DM. PRs A to D
follow [Equipment and actions](../specs/2026-12-30-equipment-and-actions-design.md), approved on 2026-12-30. Where the two
differ, the newer one counts: armor class is always calculated, and armor lives in the equipment list.

## The PRs, in landing order

| PR | Title | Waits for | DM looks first |
| --- | --- | --- | --- |
| 1 | `refactor(builder): share legal options and before/after with the browser` | – | |
| 2 | `feat(rules): check feat choices, weapon masteries and class options` | – | |
| 3 | `feat(library): record what feats and class options ask for` | 1, 2 | Yes: the form, and the 32 feats |
| 4 | `feat(builder): describe a build as legal choices` | 1, 2 | |
| 5 | `feat(builder): apply one change and read a build safely` | 4 | |
| A | `feat(party): keep equipment as a list, and armor class with it` | 3 | Yes |
| 6 | `feat(party): keep level-ups and changes as requests` | 5, A | |
| B | `feat(sheet): show what a character can do on a turn` | A | Yes |
| 7 | `feat(party): let the DM review requests` | 6, B | Yes |
| D | `feat(library): give items their own actions` | 7 | Yes: the form, and the list of items |
| 8 | `feat(builder): add the page to level up and change a character` | D | Yes |
| C | `feat(sheet): keep track of slots, uses, conditions and concentration` | D | Yes |
| 9 | `feat(builder): let players swap spells and masteries themselves` | 8, C | Yes |
| 10 | `docs(builder): prove it on the whole party and document it` | 9 | |

```
1 ─┬─ 4 ── 5 ─┬─ 6 ─┬─ 7 ── D ─┬─ 8 ─┬─ 9 ── 10
2 ─┴─ 3 ── A ─┴─ B ─┘          └─ C ─┘
```

Everything up to PRs 8 and C is merged. **Left: 9 and 10.** In a merged PR's section, an open box only means that nobody ticked it
here. The evidence is in the PR on GitHub.

- PRs 1 and 2 run side by side from `main`: they share no file. So do 3 and 4, once 1 and 2 are done.
- Side by side: 5 and A, 6 and B, 8 and C. A, 6 and C each add a migration, so they never run together. 6 and B both touch
  `characters/[id]/+page.server.ts`, and 8 and C both touch that page: the second one to merge is rebased and checked again.
- The review page (7) lands before the player's page (8), so a player can never send a request that nobody can answer.
- D runs alone, before C: both change `ActionList.svelte`. The DM asked for it after PR 7, and it's of use as soon as it's in.
- A PR branches from `main`, or from the PR it waits for if that one isn't merged yet.
- This plan and the design were committed with PR 1. The equipment and actions design, and the changes to this plan, go in
  with PR A.

## How it runs

- **Lead:** the session that got the go. It owns the design, spawns the workers, reads every diff, and runs every live and
  perf box itself. It writes no feature code.
- **Workers:** one fresh `pstack:poteto-agent` per PR, in its own worktree, because each PR is code that belongs together.
  A fix round goes to a fresh worker with the brief and the last report. The first line of each brief is
  `Read <pstack>/skills/poteto-mode/worker.md before anything else.`, then the goal, this file's path and PR number, the
  design's path, and the path of poteto mode's `SKILL.md`.
- **Models:** the lines in `~/.claude/rules/pstack-models.md`. That file doesn't exist yet, so pstack's defaults apply:
  Opus at `xhigh` for code, Opus at `high` for PR 1's moves and for checks. `/pstack:setup-pstack` changes that.
- **Worktrees lack what git ignores:** run `npm ci`, and pass `DATABASE_PATH`, `SESSION_SECRET`, `ORIGIN` and `PORT`
  instead of an `.env`. `characters/` exists only in the main checkout.
- **Copies of the database:** made from the main checkout with `BACKUP_DIR=<scratch folder> npm run backup`, which also
  checks the copy. Deleted at the end of each PR.
- **Before each PR opens:** the **no-comments** skill, limited to comments the PR itself adds. The project's own file and
  function comments stay.
- **Adversaries, once:** the **interrogate** skill on PR 6, covering PRs 4 to 6. That is where a mistake means wrong
  numbers or a player approving their own change. Only findings proven by a run count.
- **Decision log:** `.audit/character-builder.tsv` per the **show-me-your-work** skill, not committed. No player details.

**Where this run differs from pstack**

- The DM merges every PR. Going ahead covers pushing the branches and opening the PRs on GitHub, nothing more.
- Nothing runs against `data/ledger.db`. The DM updates the real database after merging.
- Skipped, since the `cursor-team-kit` plugin isn't installed: `/deslop`, `control-ui`. The built-in browser does the live
  checks.

## Boxes every PR has

- [ ] The first commit holds the failing tests, the next ones make them pass. In PR 1 it holds the pin, which passes before and after.
- [ ] `npm test`, `npm run check` and `npm run build` pass.
- [ ] No file from `characters/` and no player detail in the diff, the PR text or the log.
- [ ] The PR's own **unit**, **live** and **perf** boxes are checked, with the evidence in the PR.

**Speed before this work,** measured on 2026-12-29 on the DM's PC with a copy of the database (7 characters, 1,233
entries), 200 runs each. PR 1 adds the probe as `scripts/bench.ts`. Measure `main` again in the same sitting, since times
differ between runs.

| Probe | Middle | Slowest 5% from |
| --- | --- | --- |
| `loadContent` | 3.58 ms | 5.26 ms |
| Check and sheet, all seven | 0.42 ms | 0.95 ms |
| `openPoints` and `buildChanges`, all seven | 2.39 ms | 3.86 ms |

## Global constraints

- 2024 rules only.
- `src/lib/rules/*` and `src/lib/builder/*` stay free of SvelteKit, the database and Node modules, with relative `.ts` imports. They run in the browser and under `node --test --experimental-strip-types`, so type-only syntax.
- Nothing from `characters/` in git, the Docker image, code, tests or commit messages. Tests use made-up characters.
- Tests and checks run in memory or on a copy of the database, never on `data/ledger.db`.
- A missing choice has `missing: true` and never counts as a rule problem. A reminder has `severity: 'warning'`.
- No pick disappears without a message to the player.
- The server never takes these from the page: `allowed`, `bonuses`, `name`.
- What a character carries, wears and has spent is never part of the build. `versionOf` always gets the stored build.
- Player notes and DM notes: at most 1,000 characters. Reasons for allowing a rule: at most 300.
- The form for imported drafts (`openPoints`, `applyAnswers`, `SettleForm.svelte`) keeps its behaviour and its tests.

## Review focus

1. A character whose scores include the background's bonuses (`bonusesIncluded`) levels up and raises a score: the final score goes up by exactly the raise, before and after the split is settled. (PRs 4 and 5)
2. The connection drops or the session ends while the page saves by itself: the page keeps the work, says it isn't saved, and tries again. (PR 8)
3. The DM accepts while the player takes the request back, or either clicks twice: one of them wins, and the other gets a message. (PR 6)
4. A library entry changes between sending and accepting: accepting checks the rules again with the library as it is now. (PR 6)
5. A prepared spell becomes always prepared through a new subclass or feat: it is marked "you already have it", so it isn't paid for twice. (PR 4)
6. Reading the equipment text changes someone's armor class: it stops, and nothing is saved. (PR A)
7. The DM and the player tap at the same moment, or a slow connection sends a tap twice: a slot is spent once. (PR C)
8. A level-up is accepted while the player changes armor or spends a slot: neither is lost. (PRs 6 and C)

## Files

| File | Responsibility |
| --- | --- |
| `src/lib/rules/{types,data,calc,check}.ts` | What feats and class options ask for, and the numbers they give |
| `src/lib/rules/lookup.ts` (new) | `makeLookup`: entries by id, and options by name |
| `src/lib/builder/options.ts` (new) | Legal options, and names for splits and feats. Moved from `settle.ts` |
| `src/lib/builder/changes.ts` (new) | Before and after. Moved from `settle.ts` |
| `src/lib/builder/choices.ts` (new) | A build as sections and fields |
| `src/lib/builder/edits.ts` (new) | One change to a build, and what it removes |
| `src/lib/builder/read.ts` (new) | A clean build from untrusted input |
| `src/lib/builder/swaps.ts` (new) | Which changes skip the DM |
| `src/lib/server/party/requests.ts` (new) | Requests in the database |
| `src/routes/characters/[id]/change/` (new) | The page |
| `src/lib/characters/builder/*.svelte` (new) | Its parts, and the before and after tables |
| `src/lib/rules/gear.ts` (new) | What is worn, armor class in words, training |
| `src/lib/rules/actions.ts` (new) | Attacks, and what a character can do on a turn |
| `src/lib/rules/{resources,play,conditions}.ts` (new) | What has uses, one step of play, the 15 conditions |
| `src/lib/server/party/{equipment,play}.ts` (new) | The equipment list and the play state in the database |
| `src/routes/characters/[id]/play/` (new) | The address for live updating |
| `scripts/item-actions.ts` (new) | How the free rules' items are used on a turn |
| `scripts/fill-feats.ts` (new) | One-time: what the DM's own feats ask for |
| `scripts/bench.ts` (new) | The speed probes, on a copy of the database |

---

## PR 1: share legal options and before/after

*Merged as #7.*

**You can see:** nothing new. The form for imported drafts and the DM's review of it work as before.

**Files:** Create `src/lib/builder/{options,changes}.ts`, `src/lib/builder/options.test.ts`, `scripts/bench.ts`. Modify `src/lib/server/party/{settle,core}.ts`, `src/lib/server/party/settle.test.ts` (import paths only), `src/routes/characters/[id]/+page.server.ts`, `package.json`

**Produces:**
```ts
// options.ts
interface Option { id: string; name: string; level?: number }
interface Content { lookup: Lookup; catalog: Entry[] } // replaces settle.ts's Context
splitId, readSplit, splitName, featId, featName, classSpells // as they are in settle.ts
spellOptions(content: Content, list: string, levels: [number, number], without?: string[]): Option[];
originFeatOptions(content: Content): Option[];
// changes.ts
interface Change { label: string; before: string; after: string }
buildChanges(before: Build, after: Build, lookup: Lookup): { choices: Change[]; numbers: Change[] };
numberPairs, numbersOf // moved from core.ts, which imports them
```

- [ ] **Unit, first.** Pin today's behaviour in `options.test.ts`: the options for a druid's cantrips and level 1 and 2 spells, the origin feats with Magic Initiate three times, and every split with its name. Add `test:builder` for `src/lib/builder/*.test.ts` to `package.json`, and the same glob to `test`.
- [ ] **Build.** Move the code. `settle.ts` keeps `openPoints`, `applyAnswers` and imports. No assertion in an existing test changes.
- [ ] **The probe.** `scripts/bench.ts <copy>` prints the three lines of the table above, and refuses to open `data/ledger.db`.
- [ ] **Live.** On a copy, open a draft as its player and as the DM, change a spell, a split and an origin feat, and send it. The options and the before and after tables are the same as on `main`, compared as text.
- [ ] **Perf.** `openPoints` and `buildChanges` for all seven: fails above 1.5 times `main`.

---

## PR 2: feat choices, weapon masteries and class options

*Merged as #8.*

**You can see:** nothing new yet. The rules now know what a feat or an invocation asks for.

**First, what a feat asks for**

**Files:** Modify `src/lib/rules/{types,calc,check}.ts`, `src/lib/server/db/schema.ts`. Test: `src/lib/rules/rules.test.ts`

**Produces:**
```ts
// Entry, feats only
raises?: Ability[];            // the scores its +1 can go to; epic boons without it: any score
saveFromRaise?: boolean;       // proficiency in saving throws with the raised score
expertiseChoice?: SkillChoice; // expertise in skills the character is proficient in
skillOrExpertise?: string[];   // one of these: proficiency, or expertise if already proficient
spellChoice?: { count: number | 'proficiency'; level: number; schools?: string[]; ritual?: boolean };
weaponMastery?: boolean;       // one more weapon mastery
asks?: string;                 // a label for a choice the app only writes down, such as 'Damage type'
// Entry, spells: moved here from EntryData
school?: string; ritual?: boolean;
// FeatPick
skill?: string; mastery?: string; detail?: string;
// calc.ts
expertSkills(b: Build, lookup: Lookup): Set<string>; // b.expertise plus feats' `skill` when already proficient
```
Spells picked through `spellChoice` are stored as `SpellPick` with `grantedBy: featId` and `prepared: true`.

- [ ] **Unit.** In the fixtures, give `grappler` `raises: ['str', 'dex']`, and add `resilient` (`raises` all six, `saveFromRaise`), `skill-expert` (`skillChoice: { count: 1 }`, `expertiseChoice: { count: 1 }`, `raises` all six), `keen-mind` (`effects.abilities: { int: 1 }`, `skillOrExpertise: ['arcana', 'history', 'nature']`), `fey-touched` (`raises: ['int', 'wis', 'cha']`, `spellChoice: { count: 1, level: 1, schools: ['Divination', 'Enchantment'] }`), `ritual-caster` (`spellChoice: { count: 'proficiency', level: 1, ritual: true }`) and `unknown` (general, no `raises`). `w4` is the level 4 helper already in the file. Assertions:

| Pick at Wizard 4 | Expected codes |
| --- | --- |
| `grappler`, no `asi` | `feat-asi`, missing |
| `grappler`, `{ int: 1 }` | `feat-asi-score` |
| `grappler`, `{ dex: 2 }` | `half-feat` |
| `ability-score-improvement`, no `asi` | `feat-asi`, missing (was `asi-shape`) |
| `keen-mind`, `{ int: 1 }` | `half-feat`: its +1 is fixed |
| `keen-mind`, no `skill` | `feat-skill`, missing |
| `keen-mind`, `skill: 'stealth'` | `feat-skill` |
| `unknown`, `{ str: 1 }` | `feat-raises-unknown`, warning |
| `fey-touched`, `{ int: 1 }`, no spell | `feat-spells`, missing |
| the same with a level 1 Evocation spell | `feat-spells` |
| `ritual-caster` with 2 ritual spells | no `feat-spells` (proficiency bonus is 2) |
| `skill-expert` without its expertise | `expertise-missing`, missing |
| `boon` at level 19, no `asi` | `feat-asi`, missing |

  And the numbers: `resilient` with `{ con: 1 }` gives `saves.con.proficient === true`. `keen-mind` with `skill: 'arcana'` on a character already proficient in it gives `skills.arcana.expertise === true`; with `skill: 'nature'` it gives proficiency only.
- [ ] **Build.** `expertiseChoice` adds slots to the expertise matching in `checkSkills`. `skillProficiencies` includes each feat's `skill`. `computeSheet` uses `expertSkills` and adds the raised score of a `saveFromRaise` feat to the saving throws. In `schema.ts`, drop `school` and `ritual` from `EntryData`, which now inherits them.

**Then, weapon masteries and class options**

**Files:** Create `src/lib/rules/lookup.ts`. Modify `src/lib/rules/{types,data,check,index}.ts`, `src/lib/server/content.ts`, `src/lib/library/fields.ts` (only the label "Class option", which the new type needs to compile). Test: `src/lib/rules/rules.test.ts`, and the weapons in the fixtures of `src/lib/server/party/party.test.ts`

**Produces:**
```ts
// Entry
type: ... | 'class-option';
group?: 'invocation' | 'metamagic'; // class option; its class is in `classes`, its minimum class level in `level`
needs?: string;                     // class option: entry id of another option
reminder?: string;                  // class option: a prerequisite the DM checks
weapon?: { kind: 'simple' | 'martial'; ranged: boolean; properties: string[]; mastery: string }; // equipment
armor?: Armor;                      // equipment
// lookup.ts
optionKey(group: string, name: string): string;  // 'option:invocation:agonizing blast', lower case
makeLookup(entries: Entry[]): Lookup;            // by id, and class options and weapons by optionKey
// data.ts
FIXED_OPTIONS: Record<string, string[]> = { 'primal-order': ['Magician', 'Warden'], 'divine-order': ['Protector', 'Thaumaturge'] };
canMaster(classId: string, weapon: NonNullable<Entry['weapon']>): boolean;
```
Weapons use the group `weapon-mastery`. Builds keep storing names.

- [ ] **Unit.** Switch the fixtures' `lookup` to `makeLookup(entries)` and add Longsword (martial melee), Javelin (simple melee), Longbow (martial ranged), Rapier (martial melee, finesse), and the options Pact of the Blade, Thirsting Blade (`level: 5`, `needs` Pact of the Blade) and Agonizing Blast (`repeatable`, `reminder`).

```ts
test('which weapons a class can master', () => {
	assert.equal(canMaster('barbarian', longbow), false);
	assert.equal(canMaster('barbarian', longsword), true);
	assert.equal(canMaster('rogue', longsword), false);
	assert.equal(canMaster('rogue', rapier), true);
	assert.equal(canMaster('fighter', longbow), true);
});
```

| Case | Expected code |
| --- | --- |
| Warlock 4 with Thirsting Blade | `option-level` |
| Warlock 5 with Thirsting Blade, without Pact of the Blade | `option-needs` |
| Pact of the Blade twice | `option-repeat` |
| Agonizing Blast twice | `option-confirm` only, warning |
| A mastery the class can't take | `option-weapon` |
| The name `Laser Sword` | `option-unknown`, warning |
| `primal-order` with `Knight` | `option-unknown`, warning |

- [ ] **Build** the checks in `checkOptions`, and make `loadContent` use `makeLookup`.
- [ ] **Live.** A script runs `checkBuild` and `computeSheet` on every character in a copy, on `main` and on this branch. Every number is equal, and the only new issues are `option-unknown` reminders, which go away with PR 3. Report counts, not names.
- [ ] **Perf.** Check and sheet for all seven: fails above 1 ms. `loadContent`: fails above 5.5 ms.

---

## PR 3: the library records it

*Merged as #12.*

**You can see:** feats, invocations and Metamagic in the library say what they ask for, and the DM can add and edit them.

**Files:** Modify `src/lib/library/{fields,describe}.ts`, `src/lib/library/EntryForm.svelte`, `src/lib/server/library/{core,store}.ts`, `src/routes/library/{new,[id]/edit}/+page.server.ts`, `scripts/{seed,srd-2024}.ts`. Test: `src/lib/server/library/library.test.ts`, `src/lib/server/library/store.test.ts` (new)

**Consumes:** the `Entry` fields of PR 2.
**Produces:** entry type `class-option`, addable in the form, and seeded ids `option-<slug>`.

- [ ] **Unit.** For a feat with every new field, and for a class option, `parseEntry(type, toValues(row), …)` gives back the same `data`. Form names: `raises`, `saveFromRaise`, `expertisePicks`, `skillOrExpertise`, `spellPicks` (`1` to `6`, or `proficiency`), `spellPickLevel`, `spellPickSchools`, `spellPickRitual`, `weaponMastery`, `asks` (at most 60 characters), `group`, `needs`, `reminder` (at most 200). A feat with both `raises` and a fixed increase is refused: "Pick either a fixed increase or the scores to choose from." An option that needs an option of another class is refused.
- [ ] **Build.** Add the field groups `feat-choices` (feats) and `option` (class options) to `FieldGroup`, `FIELDS`, `parseEntry`, `toValues`, the form and `describe.ts`. `FindEntry` also returns `group`.
- [ ] **In use:** `usesOf` counts a class option when a build has its name in its group. It skips requests with state `approved`. Add a test in `src/lib/server/library/store.test.ts` against an in-memory database: set `process.env.DATABASE_PATH = ':memory:'`, then `await import('../db/index.ts')`, then `migrate(db, { migrationsFolder: './drizzle' })`. Update the `test` and `test:library` scripts only if their globs miss the file (they shouldn't).
- [ ] **Seed.** `itemRows` fills `weapon` from `equipment_categories`, `properties` and `mastery`, and `armor` from `armor_class` (`dexCap`: `null` without a maximum, `max_bonus`, or `0` without `dex_bonus`). In `srd-2024.ts`: `grappler: { raises: ['str', 'dex'] }`, and `CLASS_OPTIONS` with a one-line description in our own words for each option. Expected contents, **to be checked against the SRD 5.2.1 document before seeding**; leave out any that isn't in it:
  - *Metamagic (sorcerer, level 2):* Careful, Distant, Empowered, Extended, Heightened, Quickened, Seeking, Subtle, Transmuted and Twinned Spell.
  - *Invocations without a level:* Armor of Shadows, Eldritch Mind, Pact of the Blade, Pact of the Chain, Pact of the Tome.
  - *Warlock 2:* Agonizing Blast*, Devil's Sight, Eldritch Spear*, Fiendish Vigor, Lessons of the First Ones*, Mask of Many Faces, Misty Visions, Otherworldly Leap, Repelling Blast*. (* repeatable; the blasts and the spear have a reminder about their cantrip.)
  - *Warlock 5:* Ascendant Step, Eldritch Smite (Blade), Gaze of Two Minds, Gift of the Depths, Investment of the Chain Master (Chain), Master of Myriad Forms, One with Shadows, Thirsting Blade (Blade).
  - *Higher:* 7 Whispers of the Grave; 9 Gift of the Protectors (Tome), Lifedrinker (Blade), Visions of Distant Realms; 12 Devouring Blade (Thirsting Blade); 15 Witch Sight.

**Filling in the DM's own feats**

**Files:** Create `scripts/fill-feats.ts`. Modify `package.json` (`"fill-feats": "tsx scripts/fill-feats.ts"`). Private, not in git: `characters/feat-details.json`

**Produces:** `npm run fill-feats [file]`. The file is `{ name: string; data: Pick<EntryData, 'raises' | 'saveFromRaise' | 'expertiseChoice' | 'skillOrExpertise' | 'spellChoice' | 'weaponMastery' | 'asks'> }[]`.

- [ ] Write the script. In one transaction, it adds the fields to approved feats with `srd = false`, found by name in any case. A field that is already set is left alone and reported. A name that isn't found stops everything: "Not in the library: X. Nothing was changed." It ends with "32 filled in, 0 left alone."
- [ ] Write `characters/feat-details.json` for the 32 general feats without a recorded score, from the DM's own rules sources. Run `git status` to confirm that git ignores it.
- [ ] **Live.** On a copy, `npm run seed:no-sample` keeps the counts of the last seed, adds the class options, and gives 38 equipment entries a `weapon`. No `option-unknown` is left on any character. `npm run fill-feats` twice: 32 filled in, then 32 left alone, and no general feat apart from Ability Score Improvement is without a score. In the browser: edit a feat, add an invocation, save both, open them again, and every field is still there.
- [ ] **Perf.** `loadContent` after the seed: fails above 5.5 ms.
- [ ] **The DM looks before it merges.** The library form, and a table of the 32 feats with what each one raises and asks. `fill-feats` runs on the real database only after they confirm that table.

---

## PR 4: a build as choices

*Merged as #13.*

**You can see:** nothing new yet. This is what the page will show.

**Files:** Create `src/lib/builder/choices.ts`, `src/lib/builder/builder.test.ts`. Modify `src/lib/builder/{options,changes}.ts`, `src/lib/server/content.ts`, `scripts/bench.ts`

**Produces, before and after for every choice:**
```ts
// options.ts
Option gets: blocked?: string; // why it breaks a rule
makeContent(entries: Entry[]): Content;
armorOptions(content: Content): Option[]; // one per armor value: '14:2' → 'Breastplate, Scale Mail: 14 + Dexterity (at most 2)'
// content.ts (server)
builderEntries(campaignId: string): Entry[]; // species, lineage, background, feat, spell, subclass, class-option, and equipment with weapon or armor
```

- [ ] **Unit,** for what `buildChanges` misses today. From a druid 3 to a druid 4 with War Caster raising Wisdom, the choices include `{ label: 'Classes', before: 'Druid 3', after: 'Druid 4' }` and `{ label: 'Druid 4 feat', before: '', after: 'War Caster (+1 Wisdom)' }`. One case each for species, lineage, background, a Fighting Style, expertise, a class option, a feat's `skill`, `mastery`, `detail` and spells, armor, shield, hit point method and a hit point roll. Two equal builds give `{ choices: [], numbers: [] }`.
- [ ] **Build** that.

**Produces, the choices:**
```ts
type SectionId = 'classes' | 'feats' | 'spells' | 'skills' | 'options' | 'origin' | 'scores' | 'armor'; // in this order
type Field = { name: string; label: string; help?: string; issues: Issue[]; fresh: boolean } & (
	| { kind: 'select'; value: string; options: Option[]; none?: string }
	| { kind: 'checks'; picked: string[]; options: Option[]; count: number; atLeast?: boolean } // atLeast: the spellbook
	| { kind: 'number'; value: number | null; min: number; max: number }
	| { kind: 'tick'; value: boolean }
	| { kind: 'text'; value: string; max: number });
interface Section { id: SectionId; title: string; help?: string; suggest?: boolean; fields: Field[]; fresh: boolean; open: number }
choicesFor(base: Build, now: Build, content: Content): { sections: Section[]; other: Issue[] };
```

Field names, used by PRs 5, 8 and 9:

| Field | Names |
| --- | --- |
| Classes | `level.<class>`, `subclass.<class>`, `hpMethod`, `hp.<class>.<level>` |
| Feats | `feat.background`, `feat.species.<n>`, `feat.<class>.<level>`, `feat.<class>.style`, `feat.<class>.style2` (a Champion's second), and on each: `.raise`, `.skill`, `.mastery`, `.spells`, `.detail` |
| Magic Initiate | `mi.<list>.cantrips`, `mi.<list>.spell` |
| Spells | `cantrips.<class>`, `prepared.<class>`, `book.<class>`, `granted` (spells from other features, which can only be removed) |
| Skills and options | `skills`, `expertise`, `options.<class>.<group>` |
| Origin | `species`, `lineage`, `background` |
| Scores | `method`, `split`, `base.<ability>` |
| Armor | `armor`, `shield` (PR 5 takes these out) |

- [ ] **Unit:**

```ts
test('level 4 marks only what is new', () => {
	const { sections } = choicesFor(druid3, druid4, content);
	assert.deepEqual(sections.filter((s) => s.fresh).map((s) => s.id), ['classes', 'feats', 'spells']);
	assert.deepEqual(sections.flatMap((s) => s.fields).filter((f) => f.fresh).map((f) => f.name), ['level.druid', 'feat.druid.4', 'cantrips.druid', 'prepared.druid']);
});
test('no issue gets lost', () => {
	for (const b of [druid4, brokenFighter, warlock5, unsplitDruid]) {
		const { sections, other } = choicesFor(b, b, content);
		const shown = [...sections.flatMap((s) => s.fields.flatMap((f) => f.issues)), ...other].map((i) => i.message);
		assert.deepEqual(shown.sort(), checkBuild(b, content.lookup).map((i) => i.message).sort());
	}
});
```

  One case each:
  - A picked option that breaks a rule stays in `options` with `blocked` set to the reason. An option the player can't take yet is offered last, with `blocked`, such as "needs Strength 13".
  - A spell the character has from somewhere else has " (you already have it)" after its name. One that was picked before it became always prepared stays picked and counted, with that mark, until the player changes it. (**Review focus 5**)
  - `feat.<class>.<level>` offers every feat the character qualifies for: general feats, then origin feats, Fighting Style feats when a class has that feature, and epic boons from character level 19. The ones that aren't general say so: "Tough (origin feat)". Magic Initiate is there once for each list. It leaves out feats already taken, unless `repeatable`.
  - A feat counts what the character had when it was taken: not the later levels and raises of its own class. Raises from other classes count, since the app doesn't know the order.
  - The `.raise` options are `wis:1` for a feat with `raises`, and all +2 and +1/+1 pairs for Ability Score Improvement. A feat with a fixed increase has no `.raise`. Only an epic boon's own +1 goes past 20.
  - `unsplitDruid` (`bonusesIncluded`) has a `split` field and no `base.*` fields. Its `split` offers only splits that fit the method, and another background is `blocked` until the split is settled.
  - Method `manual` is offered only if the build has it. An armor value that isn't in the library stays as "Something else: 17".
  - Eldritch Knight spells have no count: `count` is 99 and the help says "The app doesn't know how many this subclass gets."
- [ ] **Live.** A script adds a level to each of the seven on a copy and prints section names, field names and counts. Compare with the 2024 class tables by hand: one feat each, and the right number of new cantrips, prepared spells and masteries.
- [ ] **Perf.** For one character, `choicesFor`, `computeSheet` and `buildChanges` together: slowest 5% under 16 ms, one screen frame. `builderEntries` as JSON: fails above 200 KB. The same kinds of entries are 137 KB today, before weapons, armor and class options.

---

## PR 5: one change at a time, and safe reading

*Merged as #15.*

**You can see:** nothing new yet.

- [ ] **Armor leaves the builder,** as its own commit: `choicesFor` loses the section `armor` with the fields `armor` and `shield`, and `options.ts` loses `armorOptions`, `armorId`, `readArmor` and `armorValue`. `buildChanges` loses the rows Armor and Shield. Their tests go. Armor is changed in the equipment list of PR A.

**First, changes**

**Files:** Create `src/lib/builder/edits.ts`. Test: `src/lib/builder/builder.test.ts`

**Consumes:** PR 4's field names.
**Produces:**
```ts
interface Removed { what: string; why: string }
interface Edited { build: Build; removed: Removed[] }
setField(b: Build, name: string, values: string[], content: Content, base?: Build): Edited; // an unknown name changes nothing; base: the build the player started from
addLevel(b: Build, classId: string): Build;                                   // adds the class if it's new
removeClass(b: Build, classId: string, content: Content): Edited;
```

- [ ] **Unit:**
  - `addLevel(druid3, 'druid')` changes only the level. `addLevel(druid3, 'fighter')` adds `{ classId: 'fighter', level: 1 }` last.
  - Changing species from Human to Orc removes the species feat: `{ what: 'Alert', why: 'Orc gives no origin feat' }`.
  - Removing a class removes its feats, spells, options and subclass, with one line for each pick.
  - Lowering a level from 4 to 3 removes the level 4 feat with its spells and the hit point roll. It keeps the extra prepared spell, which the checker then reports: its place is only over the count.
  - Changing a feat drops the old feat's raise, skill, mastery, detail and spells without a message, since the player replaced it.
  - Setting `split` on `unsplitDruid` keeps the final scores and clears `bonusesIncluded`. After that, another background and its split keep the starting scores and change the final ones.
  - A roll that no longer counts has a line too: of a level that went, also while the method is the average, and of level 1 of a class that is now the first.
  - **Review focus 1:** `unsplitDruid` at level 4 with `feat.druid.4` set to War Caster and `.raise` to `wis:1` has final Wisdom 18 (17 + 1). It is still 18 after setting `split`.
  - For every field of every fixture, setting it to its current value gives an equal build and no `removed`.
  - The input build is never changed.

**Then, reading what the page sent**

**Files:** Create `src/lib/builder/read.ts`. Test: `src/lib/builder/builder.test.ts`

**Produces:**
```ts
readBuild(input: unknown, keep: Build, content: Content, draft?: Build): { ok: true; build: Build } | { ok: false; problem: string };
```
`keep` is the stored build that `allowed`, `bonuses` and `name` come from. A stored `armor`, `shield` or `acOverride` comes from it too. Nothing reads those any more, but without them a build with no changes would look changed. `draft` is
what the player saved before: what it has stays readable when the library loses it.

- [ ] **Unit.** Every fixture survives a round trip through `JSON.parse(JSON.stringify(b))`. Input with its own `allowed`, `bonuses`, `name`, `armor`, `shield` or `acOverride` gives `keep`'s values. Unknown properties are dropped. Refused with "This character couldn't be read. Reload the page.":
  - not an object, or `version` isn't 2;
  - an id that isn't in the library, unless `keep` has it too;
  - an entry of the wrong type, such as a feat as `speciesId`;
  - a level outside 1 to 20, more than 12 classes, more than 400 spells, or more than 60 of anything else;
  - a score outside 1 to 30, a raise outside 0 to 2, or a hit point roll outside the class's hit die;
  - text over 100 characters;
  - `bonusesIncluded` or the method `manual`, when `keep` doesn't have it;
  - `bonusesIncluded` with another background, or without it and without a complete split, when `keep` has it;
  - a spell whose giver isn't in the build, unless `keep` had already lost it, and any new spell from Magic Initiate without a list.

  Class spells come out `prepared`, except a wizard's: nobody would see that change.
- [ ] **Live.** A script takes each of the seven on a copy to level 4 through `addLevel` and `setField` only, picking the first legal option each time. None ends with a broken rule or an open choice that it didn't have at level 3, and every one survives `readBuild`.
- [ ] **Perf.** `setField` and everything from PR 4 after it, for one character: slowest 5% under 16 ms.

---

## PR A: the equipment list

*Merged as #14.*

**You can see:** equipment is a list that players change themselves, and armor class follows what they wear.

**Design for A, B and C:** [Equipment and actions](../specs/2026-12-30-equipment-and-actions-design.md).

**Files:** Create `src/lib/rules/{gear,gear.test}.ts`, `src/lib/server/party/{equipment,equipment.test}.ts`, `src/lib/characters/EquipmentList.svelte`, `scripts/read-equipment.ts`, `drizzle/0006_*` (made by `npm run db:generate`). Modify `src/lib/rules/{types,data,calc,index}.ts`, `src/lib/server/db/schema.ts`, `src/lib/server/party/{core,store,settle}.ts`, `src/lib/server/library/{core,store}.ts`, `src/lib/library/{fields,describe}.ts`, `src/lib/library/EntryForm.svelte`, `src/routes/{+page.server.ts,characters/[id]/+page.server.ts,characters/[id]/+page.svelte}`, `scripts/{seed,srd-items,srd-2024,feat-details}.ts`, `package.json`. Leave `src/lib/builder/choices.ts` alone: PR 5 changes it.

**First, the rules**

**Produces:**
```ts
// types.ts
interface Item { id: string; entryId?: string; name: string; count: number; inUse?: boolean; bonus?: 1 | 2 | 3; actsAs?: string } // actsAs: the weapon or armor a magic item is, by entry id
type ArmorKind = 'light' | 'medium' | 'heavy' | 'shield';
Armor gets: strength?: number;           // a lower Strength costs 10 feet of speed
Entry gets: shield?: boolean;            // equipment
Effects gets: acInArmor?: number;        // Defense: 1
              mediumDexCap?: number;     // Medium Armor Master: 3
              training?: ArmorKind[]; martial?: boolean; // Lightly, Moderately and Heavily Armored, Martial Weapon Training
// data.ts, ClassRules
armor: ArmorKind[]; multiclassArmor: ArmorKind[]; martial?: 'all' | 'light' | 'finesse or light'; multiclassMartial?: boolean;
// gear.ts
armorKind(a: Armor): ArmorKind;                                   // dexCap null: light, 0: heavy, else medium
gearOf(item: Item, lookup: Lookup): { weapon?: Weapon; armor?: Armor; shield?: boolean }; // through actsAs, else entryId
wear(b: Build, items: Item[] | null, lookup: Lookup): Build;      // armor and shield from the list; null: b as it is
acLine(b: Build, items: Item[] | null, lookup: Lookup): string;   // 'Chain Mail 16, shield 2'
trainedArmor(b: Build, lookup: Lookup): Set<ArmorKind>;
isProficient(b: Build, w: Weapon, lookup: Lookup): boolean;
gearReminders(b: Build, items: Item[] | null, lookup: Lookup): Issue[]; // severity 'warning'
```
`Sheet` loses `acHint` and `acConfirmed`, and `Build` loses `acOverride`: `sheet.ac` is always calculated. An `acOverride` still in stored JSON is ignored.

| Class | Armor | When added later | Martial weapons |
| --- | --- | --- | --- |
| Barbarian | light, medium, shield | shield | all, also later |
| Bard, Warlock | light | light | |
| Cleric | light, medium, shield | the same | |
| Druid | light, shield | the same | |
| Fighter, Paladin | light, medium, heavy, shield | light, medium, shield | all, also later |
| Ranger | light, medium, shield | the same | all, also later |
| Monk | | | light, only as the first class |
| Rogue | light | light | finesse or light, only as the first class |
| Sorcerer, Wizard | | | |

Everyone is proficient with simple weapons. The option Protector adds heavy armor and all martial weapons; Warden adds medium armor and all martial weapons.

- [ ] **Unit, first,** in `gear.test.ts`. The character has Strength 14 and Dexterity 14 unless it says otherwise.

| Case | Expected |
| --- | --- |
| Nothing worn | armor class 12 |
| Chain Mail and a shield worn | 18; `acLine` 'Chain Mail 16, shield 2' |
| The same, not ticked | 12 |
| Chain Mail +1 and a shield +1 | 20 |
| Half Plate with Dexterity 16 | 17, and 18 with Medium Armor Master |
| Defense, with and without armor | +1, +0 |
| Monk 3 with Wisdom 16, then with a shield | 15, then 12 and no extra speed: a monk isn't trained with shields |
| Wizard with a shield | nothing added, and a reminder |
| Barbarian with Constitution 16 and a shield | 17 |
| Chain Mail with Strength 12 | speed 20 instead of 30, and a reminder |
| Wizard in Chain Mail | reminder: "Chain Mail: this character isn't trained with heavy armor, so they have disadvantage on Strength and Dexterity rolls and can't cast spells." |
| A magic item with `actsAs` Quarterstaff | `gearOf` gives the Quarterstaff's `weapon` |
| `items` is `null` | the same build object |

  Also: `wear` never changes its input, and `isProficient` for each row of the class table, for a rogue with a Rapier and a Longsword, and for a fighter's level added to a wizard.
- [ ] **Build.** `reviewBuild` gets a last parameter `items: Item[] | null` and wears them on both the build and `imported.before`. Every page, `saveAnswers` and `acceptDraft` pass the character's items. `versionOf` always gets the stored build.

**Then, the list**

**Produces:**
```ts
// schema.ts, characters: items (JSON Item[], nullable: not read yet), acChange (JSON { at: number; text: string }, nullable)
// store.ts
interface Me { id: string; role: string; campaignId: string }
// equipment.ts
type ItemChange =
	| { kind: 'add'; entryId?: string; name: string; count: number }
	| { kind: 'count'; id: string; count: number }
	| { kind: 'bonus'; id: string; bonus: 0 | 1 | 2 | 3 }
	| { kind: 'actsAs'; id: string; entryId: string | null }
	| { kind: 'use'; id: string; on: boolean }
	| { kind: 'remove'; id: string };
changeItem(me: Me, characterId: string, change: ItemChange): { ok: true; message?: string } | { ok: false; message: string };
readItems(text: string, b: Build, content: Content): { items: Item[]; rest: string }; // rest: the money line
itemChoices(campaignId: string, q: string): { id: string; name: string; type: string }[]; // equipment and magic items, at most 20
```

- [ ] **Unit,** in memory as in `store.test.ts`:
  - The player and the DM can change an accepted character's list. Another player and a draft are refused, and nothing changes.
  - Putting on Chain Mail takes off Leather, with the message "Leather came off." Armor class went from 13 to 16, so `acChange.text` is "put on Chain Mail. Armor class 13 → 16." A change that leaves armor class alone leaves `acChange` alone.
  - Refused with a message: more than 100 items, a name over 100 characters or empty, a count outside 1 to 999, a bonus on something that isn't a weapon, armor or shield, `actsAs` on something that isn't a magic item, an entry of another type.
  - `readItems('Light Hammer, +1\n2 × Dagger\nStudded Leather\nShield\nOdd Stone\n\nMoney: 5 gp', …)` for a build wearing Studded Leather without a shield gives a Light Hammer with `bonus: 1` in use, 2 Daggers in use, Studded Leather worn, the Shield not worn, and Odd Stone as a name only. `rest` is `Money: 5 gp`.
  - Names match in any case, and with or without "Armor" and hyphens at the end or in between ("Half Plate" finds "Half Plate Armor").
  - `usesOf` names a character who carries the entry or has it as `actsAs`.
  - `parseEntry('equipment', toValues(row), …)` gives back the same `weapon`, `armor` and `shield`. The same for a magic item.
- [ ] **Build** the list, its form actions `item` and `acBonus` (the DM: −10 to 10, saved as `bonuses.ac` through `changeBuild`), and the library form's fields for weapons and armor. Everything works without JavaScript.
- [ ] **Data.** The seed fills `armor.strength` and `shield`, and gives Defense `acInArmor: 1`. `fill-feats` also takes `effects`. The lead adds Medium Armor Master and the four training feats to `characters/feat-details.json`, and the DM confirms those five lines.
- [ ] **`npm run read-equipment`** reads the text of every character whose `items` is `null`, in one transaction. It ends with "7 characters read. Armor class is the same for all." If a number would change it stops: "Armor class would change for N characters. Nothing was changed.", with the names. `saveDraft` reads the text the same way.
- [ ] **Live.** On a copy: migrate, seed, `fill-feats`, `read-equipment`. Armor class, sheets, versions and reviews of all seven are the same before and after. In the browser, as player, other player and DM: add, change, wear, remove, and the bonus field. At 375 and 1280 pixels, light and dark, with the keyboard, without console errors.
- [ ] **Perf.** The home page and a character page on the server: fails if the middle is more than 10 ms above `main`.
- [ ] **The DM looks before it merges.** Screenshots, and the running app on the copy.

---

## PR 6: requests

*Merged as #17.*

**You can see:** nothing new yet. The server can keep, send and accept a level-up.

**Files:** Create `src/lib/server/party/requests.ts`, `src/lib/server/party/requests.test.ts`, `drizzle/0007_*` (made by `npm run db:generate`). Modify `src/lib/server/db/schema.ts`, `src/lib/server/party/store.ts`, `src/routes/characters/[id]/+page.server.ts`

**Consumes:** `readBuild`, `builderEntries`, `makeContent`; `Me` and `reviewBuild` with its `items` from PR A; `versionOf`, `allow`, `disallow` as they are.
**Produces:**
```ts
// schema.ts, change_requests: base (JSON Build, nullable), playerNote (text, nullable); kind also 'swap'
interface OpenRequest { id: string; characterId: string; kind: 'level-up' | 'fix'; state: 'draft' | 'submitted' | 'returned'; base: Build; proposed: Build; playerNote: string; dmNote: string | null; version: string; submittedAt: Date | null } // version: of the proposed build and the player's note
type Refused = { ok: false; reason: 'stale' | 'gone' | 'not-yours' | 'invalid' | 'blocked' | 'nothing'; message: string };
openRequest(campaignId: string, characterId: string): OpenRequest | null;
waitingRequests(campaignId: string): (OpenRequest & { name: string; owner: string | null })[]; // submitted, newest first
saveRequest(me: Me, characterId: string, input: { build: unknown; note: string; version: string }): { ok: true; version: string } | Refused;
sendRequest(me: Me, characterId: string, version: string): { ok: true } | Refused;
takeBackRequest(me: Me, characterId: string): { ok: true } | Refused;
discardRequest(me: Me, characterId: string, version: string): { ok: true } | Refused; // the player: draft or returned; the DM: any
returnRequest(me: Me, characterId: string, input: { note: string; version: string }): { ok: true } | Refused;
acceptRequest(me: Me, characterId: string, version: string): { ok: true } | Refused;
saveAsDm(me: Me, characterId: string, input: { build: unknown; version: string }): { ok: true } | Refused;
changeRequestBuild(campaignId: string, characterId: string, change: (b: Build) => Build): boolean; // allow and disallow, only while the request is submitted
```
`version` is always the one the page showed. A request's is a hash of its build and the player's note, so an old tab can't
wipe a note, and the DM can't accept after it changed. For a first save and for `saveAsDm` it is `versionOf` of the
approved build. Taking a request back needs none, since nothing gets lost. The first save stores the approved build as `base`.

- [ ] **Unit,** in memory as in PR 3, with a DM, two players and an accepted character:
  - Save, save again, send, return with a note, save, send, accept: the approved build is the proposal, the request is `approved`, and `openRequest` gives `null`. `kind` is `level-up`.
  - Another player gets `not-yours` from every function, and nothing changes. So does the owner from `acceptRequest`, `returnRequest` and `saveAsDm`.
  - Saving with an old version, or a second first save, gives `stale`. Saving a submitted request gives `gone`.
  - A build that slips in `allowed` is saved without it.
  - Sending a build equal to `base` gives `nothing`. So does one where `buildChanges` shows nothing, and `saveAsDm` answers the same.
  - An allowance covers one problem that reads the same, so every message says what is there: "not 3 cantrips". Accepting drops the ones that cover nothing.
  - Accepting and `saveAsDm` say so on the sheet when armor class moves: "level-up accepted. Armor class 14 → 15."
  - Accepting with a rule problem gives `blocked`. It works after `changeRequestBuild` with `allow`. An open choice doesn't block it.
  - **Review focus 3:** after `takeBackRequest`, `acceptRequest` gives `gone`. A second accept gives `gone`.
  - **Review focus 4:** the DM raises a feat's prerequisite between send and accept: `blocked`.
  - Accepting a level-up that raises Dexterity gives the new armor class by itself, with what is worn at that moment.
  - What the character carries and has spent is the same before and after accepting.
  - While a request is open, `changeBuild` returns `false`, `setOwner` returns the new value `'open-request'`, and `saveAsDm` gives `gone`. The request survives `removePlayer`, and the DM can discard it.
- [ ] Add the columns and run `npm run db:generate`. Expected: a migration with only two `ALTER TABLE change_requests ADD` lines.
- [ ] **Build.** Every function is one transaction that reads the request again first. Messages: `stale` "This changed in another tab. Reload the page to go on from there.", `gone` "This request can't be changed now. Reload the page.", `nothing` "Nothing has changed yet.".
- [ ] In the character page's actions, `allow` and `disallow` go to the request when one is open, and `owner` shows "Finish or discard the open request first." for `'open-request'`.
- [ ] **Live.** Run `npm run db:migrate` on a copy: the seven drafts and the counts per table are unchanged. Accept one character there, then take it through save, send, return, send and accept with a script. The sheet in the browser shows level 4.
- [ ] **Perf.** `saveRequest` on the copy: slowest 5% under 50 ms, next to `saveAnswers` on `main` measured the same way.
- [ ] **Interrogate** PRs 4 to 6 together. Each finding that a run proves is fixed, with a test, before PR 7 starts.

---

## PR B: actions

*Merged as #16.*

**You can see:** every sheet has an **Actions** section, with attacks and what else the character can do on a turn.

**Files:** Create `src/lib/rules/{actions,actions.test}.ts`, `src/lib/characters/ActionList.svelte`, `scripts/{action-tags,action-tags.test}.ts`. Modify `src/lib/rules/{types,index}.ts`, `src/lib/library/{fields,describe}.ts`, `src/lib/library/EntryForm.svelte`, `src/lib/server/library/{core,library.test}.ts`, `src/lib/server/content.ts` (`SHOWN_ONLY`), `src/routes/characters/[id]/{+page.server.ts,+page.svelte}`, `scripts/{seed,srd-items,srd-2024.test}.ts`

**Consumes:** `gearOf`, `wear`, `isProficient` and `Item` from PR A.
**Produces:**
```ts
// types.ts
Weapon gets: damage?: { dice: string; type: string; twoHands?: string }; range?: [number, number]; // '1d8', 'slashing', '1d10'
type ActionKind = 'action' | 'bonus' | 'reaction';
Entry gets: actions?: { name?: string; kind: ActionKind }[]; // class features, feats, species, lineages, magic items; name: when it isn't the entry's own
            cantrip?: { dice: string; type: string; roll: 'attack' | Ability; beams?: boolean }; // beams: Eldritch Blast gets more attacks, not more dice
// actions.ts
interface Attack { name: string; hit?: number; save?: { ability: Ability; dc: number }; damage: string; twoHands?: string; range?: string; mastery?: string; notes: string[]; spellId?: string }
interface Act { name: string; from: string; entryId?: string; spellId?: string }
interface Actions { times: number; attacks: Attack[]; action: Act[]; bonus: Act[]; reaction: Act[] }
actionsFor(worn: Build, items: Item[] | null, sheet: Sheet, content: Content): Actions;
EVERYONE: { name: string; text: string }[]; // Attack, Dash, Disengage, Dodge, Help, Hide, Influence, Magic, Ready, Search, Study, Utilize
```

- [ ] **Unit, first,** in `actions.test.ts`:

| Case | Expected |
| --- | --- |
| Fighter 3, Strength 16, Longsword +1 in use | `hit: 6`, `damage: '1d8+4 slashing'`, `twoHands: '1d10+4'` |
| The same, not in use | no Longsword |
| Longsword among the masteries, then not | `mastery: 'Sap'`, then none |
| Dagger with Strength 10, Dexterity 16 | uses Dexterity |
| Longbow with Archery, Dexterity 16 | `hit: 7`, range '150/600 ft.' |
| Wizard with a Longsword | no proficiency bonus, note "not proficient" |
| Monk 3 with a Dagger, Dexterity 16 | '1d6+3 piercing'; at monk 11 '1d10+3 piercing' |
| Unarmed: Strength 16, level 3; the same for monk 3 with Dexterity 16 | `hit: 5`, '4 bludgeoning'; '1d6+3 bludgeoning' |
| Fire Bolt at character level 1, 5, 11, 17 | '1d10', '2d10', '3d10', '4d10 fire' |
| Eldritch Blast at level 5 | '1d10 force', note "2 beams" |
| The same with "Agonizing Blast (Eldritch Blast)", Charisma 16 | '1d10+3 force' |
| Agonizing Blast without a name | '1d10 force', note "Agonizing Blast adds Charisma to one cantrip" |
| Sacred Flame with save DC 13 | `save: { ability: 'dex', dc: 13 }` |
| Greatsword in use and a shield worn | note "needs both hands" |
| Fighter 5, 11, 20; Ranger 5; Fighter 4 with Ranger 4 | `times` 2, 3, 4; 2; 1 |
| Rogue 3 with a Rapier | note "Sneak Attack 2d6, once per turn" |
| Wizard with a spell that isn't prepared | not listed |
| `items` is `null` | unarmed strike and spells only |

- [ ] **Data.** The seed fills `damage`, `twoHands` and `range` for all 38 weapons. `scripts/action-tags.ts` lists the action type of class features, SRD feats and species traits, and the damage cantrips of the open data. The seed stops if a name in it doesn't exist. A test checks that each tag agrees with the text: a feature tagged `bonus` mentions a Bonus Action, and so on, with the exceptions listed by name.
- [ ] **Library form.** Damage, type, damage with two hands, and range for weapons. One action type for subclass features, class features, feats and magic items. Round trip as in PR A.
- [ ] **Live.** On a copy: the lead reads the attack tables from the PDFs in `characters/` (form fields `Wpn Name`, `Wpn1 AtkBonus`, `Wpn1 Damage`, through pypdf) and compares by name. All 15 weapon rows, 7 unarmed strikes and 9 spell rows match. The magic staff needs its `actsAs` first. Report counts, not names. In the browser at 375 and 1280 pixels, light and dark: spells open in the side window, features open their text.
- [ ] **Perf.** A character page on the server: fails if the middle is more than 10 ms above PR A. `builderEntries` as JSON: fails above 200 KB.
- [ ] **The DM looks before it merges.**

---

## PR 7: the DM's side

*Merged as #19.*

**You can see:** the DM finds waiting requests on the home page, sees what changed, and accepts or returns them.

**Files:** Create `src/lib/server/party/request-view.ts` (who sees what of a request), `src/lib/characters/{RequestReview,ReviewLists}.svelte`, `src/lib/characters/builder/ChangesTable.svelte`. Modify `src/routes/characters/[id]/{+page.server.ts,+page.svelte}`, `src/routes/{+page.server.ts,+page.svelte}`

**Consumes:** `waitingRequests`, `openRequest`, `acceptRequest`, `returnRequest`, `discardRequest`, `takeBackRequest`, `buildChanges`, `wear`. The forms for accepting, returning and discarding send the `version` the page showed. Allowing a rule changes it.
**Produces:** form actions `acceptRequest`, `returnRequest`, `discardRequest` and `takeBackRequest` on the character page; `ChangesTable { changes: ReturnType<typeof buildChanges> }`, which also replaces that page's own before and after tables. `requestFor(me, listed, lookup)` and `homeRequests(me, party, lookup)`: the DM gets the content of a request only while it waits for them. `waitingRequests` also lists unsent requests of a removed player, since only the DM can discard those.

- [ ] **Home page:** waiting requests are listed with the drafts, newest first, as "Mira: level 3 → 4" or "Mira: changes", with who sent it and how many points are open or broken. A player sees their own request with its state. Other players see nothing of it.
- [ ] **Character page, DM:** the player's note, `ChangesTable`, rule problems with **Allow, because…**, warnings, what's still open, then **Accept**, **Return** with a required note, and **Discard** after a confirmation. Accept is disabled while a problem stands, with the reason next to it.
- [ ] **Character page, player:** their request's state with **Take it back** while it waits, their note and the DM's note. The sheet itself shows the approved build for everyone.
- [ ] **Live.** On a copy with a DM and two players, and a request made with PR 6's functions: allow a rule, return it, send it again, accept it. The other player can't open the request, and their forms are refused. At 375 and 1280 pixels wide, light and dark, with the keyboard, without console errors.
- [ ] **Perf.** The home page and a character page on the server: fails if the middle is more than 10 ms above `main`, measured in the same sitting.
- [ ] **The DM looks before it merges.** Screenshots, and the running app on the copy.

---

## PR D: what items do

*Merged as #20.*

**You can see:** the actions of what a character carries, such as throwing a Staff of the Python or drinking a potion. The DM can set the actions of any item.

**Files:** Create `scripts/{item-actions,item-actions.test}.ts`, `src/lib/library/ItemActions.svelte`. Modify `src/lib/rules/{types,actions,actions.test}.ts`, `src/lib/server/db/schema.ts` (a type only, no migration), `src/lib/server/content.ts`, `src/lib/server/library/{core,store,library.test}.ts`, `src/lib/library/{fields,describe,describe.test}.ts`, `src/lib/library/{EntryForm,EntryBody}.svelte`, `src/routes/library/[id]/edit/{+page.server.ts,+page.svelte}`, `src/lib/server/describe-build.ts`, `src/lib/characters/ActionList.svelte`, `scripts/seed.ts`

**Consumes:** `actionsFor`, `ActionTag`, `tagProblems`.
**Produces:**
```ts
// types.ts
ActionTag gets: text?: string; // items: one line in our own words, at most 200 characters
// actions.ts
Act gets: text?: string;
// schema.ts
EntryData gets: ownActions?: ActionTag[]; // the DM's, on an entry from the free rules. Takes the place of `actions`, also when it's empty
// content.ts
toEntry(row): actions = data.ownActions ?? data.actions; // `ownActions` never reaches the rules or the builder's page
// library/core.ts
MAX_ACTIONS = 6;
parseItemActions(form: FormValues): { ok: true; value: ActionTag[] } | { ok: false; problems: string[] }; // fields `action.<0-5>.name`, `.kind`, `.text`
// library/store.ts
saveSrd(campaignId: string, rows: SrdRow[]): void; // the seed's upsert, which keeps `ownActions`
setItemActions(campaignId: string, id: string, actions: ActionTag[] | null): boolean; // free rules' equipment and magic items only; null: back to the original
// scripts/item-actions.ts
ITEM_ACTIONS: Record<string, ActionTag[]>; NO_ITEM_ACTION: string[]; UNSAID: string[]; // by entry id
```

- [ ] **Unit, first.**

| Case | Expected |
| --- | --- |
| An item with an action and a bonus action, each with a name and text | one line under each kind, `from` is the item's name |
| An action without a name | the item's name, as now |
| Two of the same item, or the item twice on the list | its actions once |
| An item on the list by name only | no actions |
| `ownActions` next to `actions`; an empty `ownActions` | the DM's; none |
| Form: a row with only a text, a name over 60 characters, a text over 200, an unknown kind | refused, and the message names the row |
| Form: empty rows between filled ones | the filled ones, in order |
| Form: an old item with one action without a name | the same after opening and saving |
| `setItemActions` with the original list | `ownActions` is gone, so later updates come through |
| `setItemActions` on a spell, a homebrew item, or another campaign's entry | `false`, nothing changed |
| A player posts actions for an item from the free rules | refused, nothing changed |
| The seed runs again after the DM set actions, and after the DM set none | the DM's list stays; everything else is updated |
| `builderEntries` | has neither `actions` nor `ownActions` |

- [ ] **Data.** `scripts/item-actions.ts` tags what the carrier does on a turn, with a text in our own words. In the open data 113 of 262 magic items and 24 of 182 pieces of gear say it: Magic, Utilize or Bonus Action, Reaction, or an attack they replace ("replaces one attack", as with Breath Weapon). Another 57 magic items don't: 18 potions, which take a bonus action by the general rule, and 39 that mention casting a spell. Those with an action go on `UNSAID` by name. What another creature does, such as breaking free, isn't tagged. Each item that mentions a kind is tagged or on `NO_ITEM_ACTION`. The seed stops if a name doesn't exist. It warns when a tag doesn't agree with the text, when "Cast …" doesn't match that spell's casting time, and when a number in our line isn't in the text. Result: 179 items with 231 actions. Left out: seven items named in `NO_ITEM_ACTION`, and spells that take minutes, as with a Crystal Ball.
- [ ] **Library form.** For equipment and magic items the single choice becomes rows: kind, name, text, **Add an action** and **Remove**, and it works without JavaScript with the empty rows in view. On an entry from the free rules the DM can change these rows, the summary and the link. **Use the original actions** shows only when the DM's list is there. Features and feats keep their single choice.
- [ ] **Sheet.** Under Actions: the action's name, the item's name and the text. The page of the item in the library lists its actions too.
- [ ] **Live.** On a copy, after the seed: `sheet`, `review` and `versionOf` are the same for all seven characters, and only action lists of items changed. Go through every item they carry and compare its actions with its text. Report counts, not names. Then as the DM: change the Staff of the Python, see it on the sheet of a test character, run the seed again, still there, bring the original back. As a player: no way to change it. 375 and 1280 pixels, light and dark, with the keyboard, no console errors.
- [ ] **Perf.** A character page and the home page on the server: fails if the middle is more than 10 ms above PR 7.
- [ ] **The DM looks before it merges,** with the list of tagged items to read through.

---

## PR 8: the page

*Merged as #21.*

**You can see:** **Level up** and **Change something** on a character, with rules, options and numbers that update as you choose.

**Files:** Create `src/routes/characters/[id]/change/{+page.server.ts,+page.svelte}`, `src/lib/characters/builder/{SectionCard,FieldInput,NumbersBar}.svelte`. Modify `src/routes/characters/[id]/{+page.server.ts,+page.svelte}`

**Consumes:** PRs 4 to 7.
**Produces:** `/characters/<id>/change?mode=level` and `?mode=change`; form actions `save`, `send`, `discard`, `apply` (the DM).

**As built:**
- **Saving** is `AutoSave` in `src/lib/builder/autosave.ts`, tested without a page. When only the server's answer got lost, it sends
  the same work again to learn its version, before anything newer. Otherwise the next save would look like another tab's.
- **What the page holds** is `Work` in `src/lib/characters/builder/work.svelte.ts`: the build, one step back, and what is open or broken.
- **`saveAsDm` takes `allow`:** a reason for each rule the DM breaks. It counts only for a problem the change really has.
- **Level-up with several classes:** the player picks the class first. Another pick starts again from the approved build, with **Undo**.
- **The DM's Apply** has no step of its own before it: what changes is always shown right above the button.

- [x] **Load.** 404 for anyone but the character's player and the DM, for drafts, and for the sample. Send the player back to the sheet if their request is `submitted`, and the DM if any request is open. Data: `base`, `proposed`, `version`, `playerNote`, `dmNote`, `entries: builderEntries(...)`, `dm`, `mode`.
- [x] **State.** The numbers use what the character wears: `computeSheet` and `buildChanges` get `wear(build, items, lookup)`. `content = makeContent(entries)`; `now` starts as `proposed`, or as `addLevel(base, class)` for `mode=level`, where the class is the only one, or chosen first when there are several. `choicesFor`, `computeSheet` and `buildChanges` are `$derived`. Each input calls `setField` with `base`, or a corrected split moves the final scores. The page takes the `version` that each save gives back.
- [x] **Sections** as in the design's sketch: with `mode=level`, fresh or open ones first, marked **New**, and the rest under "Everything else". `SectionCard` shows "n of m chosen". Spell lists use `SpellPicker.svelte`, and the page includes `SpellPanel.svelte` (see the [spell traits design](../specs/2026-12-29-spell-traits-and-side-window-design.md)). `suggest` shows the draft form's link to suggest an entry.
- [x] **Removed picks:** a message above the sections, "Removed: Alert, because Orc gives no origin feat.", with **Undo**, which restores the build from before that change. It has `role="status"` and stays until the next change.
- [x] **Saving** one second after the last change, one save at a time, always with the latest version. States: "Saving…", "Saved 14:02", "Not saved. Trying again…" (every 10 seconds, and on the browser's `online` event), and for `stale` the message with a **Reload** button and no more saving. A redirect to `/login` shows "Your session has ended. Sign in in another tab, then come back here." Leaving with unsaved work asks first. The DM's page doesn't save by itself.
- [x] **Note:** "Note for the DM (optional)", at most 1,000 characters, saved with the changes. A returned request shows the DM's note at the top.
- [x] **Sending** saves first. With something open or broken it asks: "3 things are still open or against the rules. Send it anyway?" **Discard** asks: "Discard your changes? This can't be undone." The DM gets **Apply** instead, which shows `ChangesTable` first.
- [x] **A rule the DM breaks on purpose:** `saveAsDm` takes no `allowed` from the page, so a new rule problem gives `blocked`, and there is no request to allow it on. Add an input that only the DM has, with a reason for each problem, and let `saveAsDm` allow exactly those.
- [x] **Sheet buttons** for the player and the DM: **Level up** (not at level 20) and **Change something**, or the request's state: **Continue your changes**, or "Waiting for the DM". Remove "and can only be filled in once the character builder is there" from the draft text.
- [x] **Live.** On a copy with accepted characters, at 375 and 1280 pixels wide, light and dark: level up a druid, a fighter and a wizard to 4; change a species and undo it; leave and come back. **Review focus 2:** stop the server during an edit, start it again, and the work is saved. Every control has a label and works with the keyboard. No console errors.
- [x] **Perf.** In the browser, from an input to the updated page: slowest 5% of 50 changes under 50 ms on the DM's PC.
- [ ] **The DM looks before it merges.** Screenshots, and the running app on the copy.

---

## PR C: keeping track

*Merged as #22.*

**You can see:** spell slots and uses to tick off, conditions, concentration, and buttons for a short and a long rest.

**Files:** Create `src/lib/rules/{resources,resources.test,conditions,play,play.test}.ts`, `src/lib/server/party/{play,play.test}.ts`, `src/routes/characters/[id]/play/+server.ts`, `src/lib/characters/play/{PlayBar,Boxes,Counter}.svelte`, `drizzle/0008_*` (made by `npm run db:generate`). Modify `src/lib/server/db/schema.ts`, `src/lib/characters/ActionList.svelte`, `src/routes/characters/[id]/{+page.server.ts,+page.svelte}` (one line for `PlayBar`, and the slots)

**Consumes:** `actionsFor`, `Me`, `computeSheet`.
**Produces:**
```ts
// resources.ts
interface Resource { id: string; name: string; max: number; short?: 'all' | 'one'; pool?: boolean } // a long rest always gives everything back
resourcesOf(b: Build, lookup: Lookup): Resource[];
// play.ts, pure
interface Counter { id: string; name: string; max: number; back: 'short' | 'long' | 'never' }
interface Play { spent: Record<string, number>; conditions: string[]; exhaustion: number; concentration: string | null; own: Counter[]; undo?: Omit<Play, 'undo'> }
// keys of `spent`: 'slot:1' to 'slot:9', 'pact', a Resource id, or 'own:<id>'
type Step =
	| { kind: 'spend'; what: string; from: number; to: number }
	| { kind: 'condition'; name: string; on: boolean }
	| { kind: 'exhaustion'; from: number; to: number }
	| { kind: 'concentrate'; spellId: string | null }
	| { kind: 'rest'; long: boolean } | { kind: 'undo' }
	| { kind: 'track'; name: string; max: number; back: Counter['back'] } | { kind: 'untrack'; id: string };
interface Limits { max: Record<string, number>; short: Record<string, 'all' | 'one'>; concentration: string[]; tireless: boolean }
limitsOf(b: Build, sheet: Sheet, content: Content): Limits;
step(p: Play, s: Step, l: Limits): { ok: true; play: Play; message?: string } | { ok: false; reason: 'stale' | 'invalid'; message: string };
// conditions.ts
CONDITIONS: Record<string, { name: string; text: string; attacks?: string; saves?: string; checks?: string; speed?: string; stops?: boolean }>; // 15, in our own words
// party/play.ts; schema.ts, characters: play (JSON Play, nullable)
readPlay(me: Me, characterId: string): { play: Play; stamp: string } | null; // stamp also changes with the build and the items
takeStep(me: Me, characterId: string, s: Step): { ok: true; play: Play; stamp: string; message?: string } | { ok: false; status: 403 | 404 | 409 | 400; message: string };
```
`GET /characters/<id>/play` gives `readPlay`, and `POST` takes one `Step` as JSON. Both check who is asking, as the page does.

**As built:**
- **Two stamps.** `readPlay` and `takeStep` give `stamp`, which changes with what is spent, and `sheet`, which changes with the build and the
  items. Only a new `sheet` reloads the page's numbers.
- **A rest and undo** send the `stamp` the page was looking at. They don't say what they start from, so without it a tap that arrives twice
  would give back two uses. A rest the server takes by itself, such as the tabletop's, leaves it out.
- **Concentrate** stands in the sheet's spell lists, where each spell has a line of its own, not under Actions.
- **Uses without an action** and the player's own counters are in **Other uses**, below the spell slots.
- **Also in the table:** Natural Recovery has two uses, a free spell and spell slots. Nature Magician 1 (druid 20). Boon of Fate 1 (short rest: all).
  A cleric with paladin levels has both Channel Divinities apart, as the 2024 text says.
- **After merging:** `npm run db:migrate`, and `npm run seed:no-sample`, which marks Protection from Evil and Good as a concentration spell. The
  open data says it only in the duration.

**What has uses,** from the text of the open 2024 data. "Ability" is the modifier, at least 1. PB is the proficiency bonus.

| Class | Uses (from level) | Short rest |
| --- | --- | --- |
| Barbarian | Rage 2, 3 (3), 4 (6), 5 (12), 6 (17); Persistent Rage 1 (15) | Rage: one |
| Bard | Bardic Inspiration: Charisma | all, from level 5 |
| Cleric | Channel Divinity 2 (2), 3 (6), 4 (18); Divine Intervention 1 (10) | Channel Divinity: one |
| Druid | Wild Shape 2 (2), 3 (6), 4 (17); Wild Resurgence 1 (5) | Wild Shape: one |
| Fighter | Second Wind 2, 3 (4), 4 (10); Action Surge 1 (2), 2 (17); Indomitable 1 (9), 2 (13), 3 (17) | Second Wind: one; Action Surge: all |
| Monk | Focus Points = level (2), pool; Uncanny Metabolism 1 (2) | Focus Points: all |
| Paladin | Lay on Hands 5 × level, pool; Channel Divinity 2 (3), 3 (11); Paladin's Smite 1 (2); Faithful Steed 1 (5) | Channel Divinity: one |
| Ranger | Favored Enemy 2, 3 (5), 4 (9), 5 (13), 6 (17); Tireless: Wisdom (10); Nature's Veil: Wisdom (14) | |
| Rogue | Stroke of Luck 1 (20) | all |
| Sorcerer | Innate Sorcery 2; Sorcery Points = level (2), pool; Sorcerous Restoration 1 (5) | |
| Warlock | Magical Cunning 1 (2); Contact Patron 1 (9); Mystic Arcanum 1 each (11, 13, 15, 17) | |
| Wizard | Arcane Recovery 1; Signature Spells 2 (20) | Signature Spells: all |

- **Subclasses:** Berserker, Intimidating Presence 1 (14). Land, Natural Recovery 1 (6). Open Hand, Wholeness of Body: Wisdom (6). Devotion, Holy Nimbus 1 (20). Draconic, Dragon Wings 1 (14) and Dragon Companion 1 (18). Fiend, Dark One's Own Luck: Charisma (6) and Hurl Through Hell 1 (14).
- **Species:** Dragonborn, Breath Weapon PB and Draconic Flight 1 (5). Dwarf, Stonecunning PB. Goliath, Giant Ancestry PB and Large Form 1 (5). Orc, Adrenaline Rush PB (short rest: all) and Relentless Endurance 1. Forest gnome, Speak with Animals PB. Levels here are character levels.
- **Feats:** Lucky PB. Each spell of level 1 or higher that a feat or a lineage gives: 1. Not for Ritual Caster's spells.
- **Rests:** pact slots come back on a short rest, other slots on a long one. A ranger with Tireless loses one level of exhaustion on a short rest too.

- [x] **Unit, first.** `resources.test.ts`: every class at levels 1, 3, 5, 11 and 20 against this table, and one test for each species and feat line. A wizard with Fey Touched has 1 Misty Step and 1 of the chosen spell. In `play.test.ts`:

| Step | Expected |
| --- | --- |
| Spend `slot:1` from 1 to 2, of 4 | 2 spent |
| The same step again | `stale`, "Someone changed this first. It now says 2 spent." |
| From 4 to 5, of 4 | `invalid` |
| A slot level the character doesn't have, or an unknown resource | `invalid` |
| Short rest: 2 Rages spent, 2 pact slots, 1 `slot:1` | 1, 0, 1 |
| Long rest: anything spent, exhaustion 2, Poisoned, concentrating | nothing spent, 1, still Poisoned, not concentrating |
| Undo after a rest; undo twice; undo after another step | as before the rest; `invalid`; `invalid` |
| Concentrate on Bless, then on Bane | Bane, "Concentration on Bless ended." |
| Concentrate on Fireball | `invalid` |
| Add Stunned, Unconscious, Incapacitated, Paralyzed or Petrified while concentrating | concentration ends, with the message |
| Add Poisoned while concentrating | it stays |
| Exhaustion to 7 | `invalid` |
| Own counter "Staff" of 10, spend 3, short rest, long rest, with `back: 'long'` | 3 spent, then 0 |
| A 21st counter, a name over 60 characters, a `max` outside 1 to 99 | `invalid` |
| The build loses a level: 4 spent of 4, now 3 | shows 3 of 3 |

  In `party/play.test.ts`, in memory: the player and the DM can take steps. Another player reads, but gets 403 for a step. A draft gives 404 for a step from anyone. A build that is accepted later keeps what was spent. `versionOf` the build never changes.
- [x] **Build.** The bar at the top of the sheet has conditions, concentration and the rest buttons. Boxes stand next to the slots and in `ActionList`. The concentration line says "Constitution save +2, DC 10 or half the damage (30 at most)", and "with advantage" for War Caster or Eldritch Mind. Notes of conditions stand by the attacks, saving throws, skills and speed they affect. A long rest asks first, and **Undo** stays until the next change.
- [x] **Live updating.** While the page is visible it asks every 10 seconds, and at once when it becomes visible. A new `stamp` with the same `play` reloads the page's data. A failed step goes back with "Not saved. Try again." After a sign-out it says "Your session has ended. Sign in again." and stops asking.
- [x] **Live.** On a copy with two browsers, the DM and the player: both spend the same slot at once, and it's spent once. The DM adds Stunned, and within 10 seconds the player sees it and concentration has ended. Stop the server during a tap: the box goes back. At 375 pixels every box can be tapped, at least 44 pixels high. With the keyboard and a screen reader's names, light and dark, no console errors.
- [x] **Perf.** `GET …/play`: slowest 5% under 20 ms on the copy. The character page: fails if the middle is more than 10 ms above PR D.
- [ ] **The DM looks before it merges.**

---

## PR 9: swaps

**You can see:** players change prepared spells and weapon masteries themselves, and the sheet shows the last swap. The DM can do it
for them.

**Files:** Create `src/lib/builder/swaps.ts`. Modify `src/lib/server/party/{requests,requests.test}.ts`, `src/lib/builder/builder.test.ts`, the page from PR 8 and the character page

**Produces:**
```ts
// swaps.ts
swapFields(b: Build): string[]; // 'prepared.<class>' for cleric, druid, paladin, ranger and wizard; 'options.<class>.weapon-mastery'
swapBetween(before: Build, after: Build, lookup: Lookup): { out: string[]; in: string[] } | null; // names; null: not an allowed swap
carrySwap(before: Build, after: Build, request: Build): Build;
// requests.ts
// The character's player or the DM. `version`: the approved build's
saveSwap(me: Me, characterId: string, input: { build: unknown; version: string }): { ok: true } | Refused;
latestSwap(characterId: string, lookup: Lookup): { at: Date; out: string[]; in: string[] } | null; // from the row's base and proposed
```

- [ ] **Unit, for `swaps.ts`.** Allowed: a druid's Moonbeam for Barkskin, a wizard preparing another spell from the book, a mastery, filling an empty place. Not allowed (`null`): a cantrip, a bard's prepared spell, a spell added to the wizard's book, a swap plus any other change, a swap that adds a broken rule or an open choice, no change at all. A rule that was already broken before doesn't stop a swap. `carrySwap` takes out what was taken out and adds what was added once, and leaves the request's other changes alone.
- [ ] **Unit, for `requests.ts`:**
  - `saveSwap` changes the approved build, and stores a `swap` request that is already `approved`.
  - The player and the DM can both swap, whoever has an open request. Another player is refused.
  - With an open request, `base` and `proposed` get the swap too, and it can still be accepted. `base` is set to exactly the build
    that was stored, since `acceptRequest` only accepts when the two are equal.
  - If the carried swap gives a submitted request a new problem or open choice, its state becomes `returned`, with the DM note "A spell or mastery swap changed this request. Check it and send it again." It doesn't say whose swap, since the DM can make one too.
  - `sendRequest` with only an allowed swap saves it as a swap and removes the request.
  - A build that isn't a swap is refused.
  - `saveSwap` goes through `dropUnusedAllowed`, like accepting. A swap carried into a request changes its `version`, so a page that is open on it has to be reloaded.
- [ ] **Load:** `?mode=swap` opens for the player and the DM, also while a request is open. PR 8's `load` sends people back to the sheet
  then: the DM always, and the player once it's sent. Swap mode skips that. It gives the approved build and its version, and nothing of
  the request, which the DM may not see before it's sent.
- [ ] **Page:** `?mode=swap` shows only `swapFields`, starts from the approved build, and has a **Save** button instead of saving by itself. In the other modes the button says **Save** when `swapBetween` finds a swap.
- [ ] **Sheet:** for the player and the DM, the button **Swap spells or masteries** when `swapFields` isn't empty, also while a request is open. Below the spells: "Last swap, 29 December: Moonbeam for Barkskin."
- [ ] **Live.** Swap while a level-up waits for the DM, as the player and once more as the DM, then accept it: the sheet has both. Try to post a cantrip as a swap: refused.
- [ ] **Perf.** A character page on the server: fails if the middle is more than 10 ms above `main` with PRs 8 and C, measured in the same sitting. On
  2027-01-01 that was 11 ms.
- [ ] **The DM looks before it merges.** The button, the swap view and the line on the sheet.

---

## PR 10: the whole party, and the documents

**You can see:** the party can level up for real once the DM updates their database.

**Files:** Modify `SPEC.md`, `README.md`, `src/lib/builder/builder.test.ts`

- [ ] **Each class from 3 to 4** as a test in `builder.test.ts`: after `addLevel` and the fresh choices, `checkBuild` has no issues. Also Fighter 4 with Wizard 1, level 19 with an epic boon, and rolled hit points.
- [ ] **SPEC.md:** the class option type, feat fields, requests, swaps, the new columns, equipment, actions and play state, and the build plan (a character from scratch, then the D&D Beyond checklist). Armor class is calculated, no longer typed in. Spent slots and inventory are no longer listed as left out; hit points and gold are. **README.md:** "What's in slice 5", how to level up and approve, and how to update: `npm run db:migrate`, `npm run seed:no-sample`, `npm run fill-feats`, `npm run read-equipment`.
- [ ] **Live.** The design's full flow on a fresh copy, at 375 pixels wide: level up, leave, come back, send, return, send, swap while it waits, accept. Then all seven: accept each draft, level it to 4 with a plausible feat, and check the numbers by hand against the 2024 rules: hit points, proficiency bonus, scores, saves, save DC, spell slots, cantrips, prepared spells, armor class, attacks and number of uses. Write down only whether they match. Delete the copy.
- [ ] **Perf.** Run `scripts/bench.ts` once more and put the table next to the one above.

## Known limits

From the design, plus what was found while planning and in the review of PR 6:

- **Pact of the Tome:** its spells stay on the character and can be removed, but the page doesn't offer new ones.
- **Lessons of the First Ones:** the origin feat it gives has no place in a build. The option has a reminder that says so.
- **Mystic Arcanum** (warlock 11, 13, 15 and 17) and **Magical Discoveries** (College of Lore 6): the spells have no place in a build. A line next to the class's spells asks the player to put them in the note.
- **The order of classes:** the app knows the first class, not the order of the levels after it. A raise from another class counts for a feat's prerequisite, even if it came later.
- **Spells from a feature the app doesn't know** are kept as they were, and nobody checks that the character still has the feature.

## Not proven yet

- **The class option list** matches a web copy of the SRD 5.2, not the official 5.2.1 document.
- **Ten players asking every 10 seconds** through the funnel. On the DM's PC without the funnel, ten at 20 times that rate got their
  answers in 9 ms, and 95% of them within 30 ms.
- **A real phone.** The live boxes use a phone-sized window.
- **Reviewers from another vendor.** pstack wants one on its panels. In Claude Code all seats are Claude models.
