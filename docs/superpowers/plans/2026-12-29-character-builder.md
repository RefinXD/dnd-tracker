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

**Design:** [Character builder design](../specs/2026-12-29-character-builder-design.md), approved by the DM.

## The PRs, in landing order

| PR | Title | Waits for | DM looks first |
| --- | --- | --- | --- |
| 1 | `refactor(builder): share legal options and before/after with the browser` | – | |
| 2 | `feat(rules): check feat choices, weapon masteries and class options` | – | |
| 3 | `feat(library): record what feats and class options ask for` | 1, 2 | Yes: the form, and the 32 feats |
| 4 | `feat(builder): describe a build as legal choices` | 1, 2 | |
| 5 | `feat(builder): apply one change and read a build safely` | 4 | |
| 6 | `feat(party): keep level-ups and changes as requests` | 5 | |
| 7 | `feat(party): let the DM review requests` | 3, 6 | Yes |
| 8 | `feat(builder): add the page to level up and change a character` | 7 | Yes |
| 9 | `feat(builder): let players swap spells and masteries themselves` | 8 | Yes |
| 10 | `docs(builder): prove it on the whole party and document it` | 9 | |

```
1 ─┬─ 4 ── 5 ── 6 ──┬─ 7 ── 8 ── 9 ── 10
2 ─┴─ 3 ────────────┘
```

- PRs 1 and 2 run side by side from `main`: they share no file. So do 3 and 4, once 1 and 2 are done.
- The review page (7) lands before the player's page (8), so a player can never send a request that nobody can answer.
- A PR branches from `main`, or from the PR it waits for if that one isn't merged yet.
- This plan and the design are committed with PR 1.
- `stronger-passwords` also changes the README. Merge it before PR 10 to avoid a conflict.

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
- The server never takes these from the page: `allowed`, `bonuses`, `name`, `acOverride`.
- Player notes and DM notes: at most 1,000 characters. Reasons for allowing a rule: at most 300.
- The form for imported drafts (`openPoints`, `applyAnswers`, `SettleForm.svelte`) keeps its behaviour and its tests.

## Review focus

1. A character whose scores include the background's bonuses (`bonusesIncluded`) levels up and raises a score: the final score goes up by exactly the raise, before and after the split is settled. (PRs 4 and 5)
2. The connection drops or the session ends while the page saves by itself: the page keeps the work, says it isn't saved, and tries again. (PR 8)
3. The DM accepts while the player takes the request back, or either clicks twice: one of them wins, and the other gets a message. (PR 6)
4. A library entry changes between sending and accepting: accepting checks the rules again with the library as it is now. (PR 6)
5. A prepared spell becomes always prepared through a new subclass or feat: it is marked "you already have it", so it isn't paid for twice. (PR 4)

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
| `scripts/fill-feats.ts` (new) | One-time: what the DM's own feats ask for |
| `scripts/bench.ts` (new) | The speed probes, on a copy of the database |

---

## PR 1: share legal options and before/after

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
| Feats | `feat.background`, `feat.species.<n>`, `feat.<class>.<level>`, `feat.<class>.style`, and on each: `.raise`, `.skill`, `.mastery`, `.spells`, `.detail` |
| Magic Initiate | `mi.<list>.cantrips`, `mi.<list>.spell` |
| Spells | `cantrips.<class>`, `prepared.<class>`, `book.<class>`, `granted` (spells from other features, which can only be removed) |
| Skills and options | `skills`, `expertise`, `options.<class>.<group>` |
| Origin | `species`, `lineage`, `background` |
| Scores | `method`, `split`, `base.<ability>` |
| Armor | `armor`, `shield` |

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
  - `feat.<class>.<level>` offers general feats, and epic boons from class level 19. It leaves out feats already taken, unless `repeatable`.
  - The `.raise` options are `wis:1` for a feat with `raises`, and all +2 and +1/+1 pairs for Ability Score Improvement. A feat with a fixed increase has no `.raise`.
  - `unsplitDruid` (`bonusesIncluded`) has a `split` field and no `base.*` fields. Its `split` offers only splits that fit the method.
  - Method `manual` is offered only if the build has it. An armor value that isn't in the library stays as "Something else: 17".
  - Eldritch Knight spells have no count: `count` is 99 and the help says "The app doesn't know how many this subclass gets."
- [ ] **Live.** A script adds a level to each of the seven on a copy and prints section names, field names and counts. Compare with the 2024 class tables by hand: one feat each, and the right number of new cantrips, prepared spells and masteries.
- [ ] **Perf.** For one character, `choicesFor`, `computeSheet` and `buildChanges` together: slowest 5% under 16 ms, one screen frame. `builderEntries` as JSON: fails above 200 KB. The same kinds of entries are 137 KB today, before weapons, armor and class options.

---

## PR 5: one change at a time, and safe reading

**You can see:** nothing new yet.

**First, changes**

**Files:** Create `src/lib/builder/edits.ts`. Test: `src/lib/builder/builder.test.ts`

**Consumes:** PR 4's field names.
**Produces:**
```ts
interface Removed { what: string; why: string }
interface Edited { build: Build; removed: Removed[] }
setField(b: Build, name: string, values: string[], content: Content): Edited; // an unknown name changes nothing
addLevel(b: Build, classId: string): Build;                                   // adds the class if it's new
removeClass(b: Build, classId: string, content: Content): Edited;
```

- [ ] **Unit:**
  - `addLevel(druid3, 'druid')` changes only the level. `addLevel(druid3, 'fighter')` adds `{ classId: 'fighter', level: 1 }` last.
  - Changing species from Human to Orc removes the species feat: `{ what: 'Alert', why: 'Orc gives no origin feat' }`.
  - Removing a class removes its feats, spells, options and subclass, with one line for each pick.
  - Lowering a level from 4 to 3 removes the level 4 feat with its spells and the hit point roll. It keeps the extra prepared spell, which the checker then reports: its place is only over the count.
  - Changing a feat drops the old feat's raise, skill, mastery, detail and spells without a message, since the player replaced it.
  - Setting `split` on `unsplitDruid` keeps the final scores and clears `bonusesIncluded`.
  - **Review focus 1:** `unsplitDruid` at level 4 with `feat.druid.4` set to War Caster and `.raise` to `wis:1` has final Wisdom 18 (17 + 1). It is still 18 after setting `split`.
  - For every field of every fixture, setting it to its current value gives an equal build and no `removed`.
  - The input build is never changed.

**Then, reading what the page sent**

**Files:** Create `src/lib/builder/read.ts`. Test: `src/lib/builder/builder.test.ts`

**Produces:**
```ts
readBuild(input: unknown, keep: Build, content: Content): { ok: true; build: Build } | { ok: false; problem: string };
```
`keep` is the stored build that `allowed`, `bonuses`, `name` and `acOverride` come from.

- [ ] **Unit.** Every fixture survives a round trip through `JSON.parse(JSON.stringify(b))`. Input with its own `allowed`, `bonuses`, `name` or `acOverride` gives `keep`'s values. Unknown properties are dropped. Refused with "This character couldn't be read. Reload the page.":
  - not an object, or `version` isn't 2;
  - an id that isn't in the library, unless `keep` has it too;
  - an entry of the wrong type, such as a feat as `speciesId`;
  - a level outside 1 to 20, more than 12 classes, more than 400 spells, or more than 60 of anything else;
  - a score outside 1 to 30, a raise outside 0 to 2, or a hit point roll outside the class's hit die;
  - text over 100 characters;
  - `bonusesIncluded` or the method `manual`, when `keep` doesn't have it.
- [ ] **Live.** A script takes each of the seven on a copy to level 4 through `addLevel` and `setField` only, picking the first legal option each time. None ends with a broken rule or an open choice that it didn't have at level 3, and every one survives `readBuild`.
- [ ] **Perf.** `setField` and everything from PR 4 after it, for one character: slowest 5% under 16 ms.

---

## PR 6: requests

**You can see:** nothing new yet. The server can keep, send and accept a level-up.

**Files:** Create `src/lib/server/party/requests.ts`, `src/lib/server/party/requests.test.ts`, `drizzle/0005_*` (made by `npm run db:generate`). Modify `src/lib/builder/changes.ts`, `src/lib/server/db/schema.ts`, `src/lib/server/party/store.ts`, `src/routes/characters/[id]/+page.server.ts`

**Consumes:** `readBuild`, `builderEntries`, `makeContent`; `versionOf`, `reviewBuild`, `allow`, `disallow` as they are.
**Produces:**
```ts
// schema.ts, change_requests: base (JSON Build, nullable), playerNote (text, nullable); kind also 'swap'
interface Me { id: string; role: string; campaignId: string }
interface OpenRequest { id: string; characterId: string; kind: 'level-up' | 'fix'; state: 'draft' | 'submitted' | 'returned'; base: Build; proposed: Build; playerNote: string; dmNote: string | null; version: string; submittedAt: Date | null }
type Refused = { ok: false; reason: 'stale' | 'gone' | 'not-yours' | 'invalid' | 'blocked' | 'nothing' | 'needs-ac'; message: string };
openRequest(campaignId: string, characterId: string): OpenRequest | null;
waitingRequests(campaignId: string): (OpenRequest & { name: string; owner: string | null })[]; // submitted, newest first
saveRequest(me: Me, characterId: string, input: { build: unknown; note: string; version: string | null }): { ok: true; version: string } | Refused;
sendRequest(me: Me, characterId: string, version: string): { ok: true } | Refused;
takeBackRequest(me: Me, characterId: string): { ok: true } | Refused;
discardRequest(me: Me, characterId: string): { ok: true } | Refused;     // the player: draft or returned; the DM: any
returnRequest(me: Me, characterId: string, note: string): { ok: true } | Refused;
acceptRequest(me: Me, characterId: string, version: string, ac: number | null): { ok: true } | Refused;
saveAsDm(me: Me, characterId: string, input: { build: unknown; version: string; ac: number | null }): { ok: true } | Refused;
changeRequestBuild(campaignId: string, characterId: string, change: (b: Build) => Build): boolean; // allow and disallow
// src/lib/builder/changes.ts, since the page needs it too
movedAc(base: Build, after: Build, lookup: Lookup): { ac: number | undefined; ask: boolean };
```
`version` is `versionOf(proposed)` for a request. For a first save (`null`) there must be no open request. For `saveAsDm` it is `versionOf` of the approved build. The first save stores the approved build as `base`.

- [ ] **Unit,** in memory as in PR 3, with a DM, two players and an accepted character:
  - Save, save again, send, return with a note, save, send, accept: the approved build is the proposal, the request is `approved`, and `openRequest` gives `null`. `kind` is `level-up`.
  - Another player gets `not-yours` from every function, and nothing changes. So does the owner from `acceptRequest`, `returnRequest` and `saveAsDm`.
  - Saving with an old version, or a second first save, gives `stale`. Saving a submitted request gives `gone`.
  - A build that slips in `allowed` is saved without it.
  - Sending a build equal to `base` gives `nothing`.
  - Accepting with a rule problem gives `blocked`. It works after `changeRequestBuild` with `allow`. An open choice doesn't block it.
  - **Review focus 3:** after `takeBackRequest`, `acceptRequest` gives `gone`. A second accept gives `gone`.
  - **Review focus 4:** the DM raises a feat's prerequisite between send and accept: `blocked`.
  - `movedAc`: confirmed 14 with a calculated 14, and Dexterity going up a step, gives `{ ac: 15, ask: false }`. Confirmed 17 with a calculated 14 gives `ask: true`; then accepting without `ac` gives `needs-ac`, and with 18 stores 18. If the calculated number doesn't change, `ask` is false and the confirmed number stays.
  - While a request is open, `changeBuild` returns `false`, `setOwner` returns the new value `'open-request'`, and `saveAsDm` gives `gone`. The request survives `removePlayer`, and the DM can discard it.
- [ ] Add the columns and run `npm run db:generate`. Expected: a migration with only two `ALTER TABLE change_requests ADD` lines.
- [ ] **Build.** Every function is one transaction that reads the request again first. Messages: `stale` "This changed in another tab. Reload the page to go on from there.", `gone` "This request can't be changed now. Reload the page.", `nothing` "Nothing has changed yet.", `needs-ac` "Enter the new armor class.".
- [ ] In the character page's actions, `allow` and `disallow` go to the request when one is open, and `owner` shows "Finish or discard the open request first." for `'open-request'`.
- [ ] **Live.** Run `npm run db:migrate` on a copy: the seven drafts and the counts per table are unchanged. Accept one character there, then take it through save, send, return, send and accept with a script. The sheet in the browser shows level 4.
- [ ] **Perf.** `saveRequest` on the copy: slowest 5% under 50 ms, next to `saveAnswers` on `main` measured the same way.
- [ ] **Interrogate** PRs 4 to 6 together. Each finding that a run proves is fixed, with a test, before PR 7 starts.

---

## PR 7: the DM's side

**You can see:** the DM finds waiting requests on the home page, sees what changed, and accepts or returns them.

**Files:** Create `src/lib/characters/RequestReview.svelte`, `src/lib/characters/builder/ChangesTable.svelte`. Modify `src/routes/characters/[id]/{+page.server.ts,+page.svelte}`, `src/routes/{+page.server.ts,+page.svelte}`

**Consumes:** `waitingRequests`, `openRequest`, `acceptRequest`, `returnRequest`, `discardRequest`, `takeBackRequest`, `movedAc`, `buildChanges`.
**Produces:** form actions `acceptRequest`, `returnRequest`, `discardRequest` and `takeBackRequest` on the character page; `ChangesTable { changes: ReturnType<typeof buildChanges> }`, which also replaces that page's own before and after tables.

- [ ] **Home page:** waiting requests are listed with the drafts, newest first, as "Mira: level 3 → 4" or "Mira: changes", with who sent it and how many points are open or broken. A player sees their own request with its state. Other players see nothing of it.
- [ ] **Character page, DM:** the player's note, `ChangesTable`, rule problems with **Allow, because…**, warnings, what's still open, then **Accept**, **Return** with a required note, and **Discard** after a confirmation. Accept is disabled while a problem stands, with the reason next to it. The armor class field shows when `movedAc` asks: "Armor class was confirmed at 17 and may have changed. New number:".
- [ ] **Character page, player:** their request's state with **Take it back** while it waits, their note and the DM's note. The sheet itself shows the approved build for everyone.
- [ ] **Live.** On a copy with a DM and two players, and a request made with PR 6's functions: allow a rule, return it, send it again, accept it. The other player can't open the request, and their forms are refused. At 375 and 1280 pixels wide, light and dark, with the keyboard, without console errors.
- [ ] **Perf.** The home page and a character page on the server: fails if the middle is more than 10 ms above `main`, measured in the same sitting.
- [ ] **The DM looks before it merges.** Screenshots, and the running app on the copy.

---

## PR 8: the page

**You can see:** **Level up** and **Change something** on a character, with rules, options and numbers that update as you choose.

**Files:** Create `src/routes/characters/[id]/change/{+page.server.ts,+page.svelte}`, `src/lib/characters/builder/{SectionCard,FieldInput,NumbersBar}.svelte`. Modify `src/routes/characters/[id]/{+page.server.ts,+page.svelte}`

**Consumes:** PRs 4 to 7.
**Produces:** `/characters/<id>/change?mode=level` and `?mode=change`; form actions `save`, `send`, `discard`, `apply` (the DM).

- [ ] **Load.** 404 for anyone but the character's player and the DM, for drafts, and for the sample. Send the player back to the sheet if their request is `submitted`, and the DM if any request is open. Data: `base`, `proposed`, `version`, `playerNote`, `dmNote`, `entries: builderEntries(...)`, `dm`, `mode`.
- [ ] **State.** `content = makeContent(entries)`; `now` starts as `proposed`, or as `addLevel(base, class)` for `mode=level`, where the class is the only one, or chosen first when there are several. `choicesFor`, `computeSheet` and `buildChanges` are `$derived`. Each input calls `setField`.
- [ ] **Sections** as in the design's sketch: with `mode=level`, fresh or open ones first, marked **New**, and the rest under "Everything else". `SectionCard` shows "n of m chosen". Spell lists use `SpellPicker.svelte`, and the page includes `SpellPanel.svelte` (see the [spell traits design](../specs/2026-12-29-spell-traits-and-side-window-design.md)). `suggest` shows the draft form's link to suggest an entry.
- [ ] **Removed picks:** a message above the sections, "Removed: Alert, because Orc gives no origin feat.", with **Undo**, which restores the build from before that change. It has `role="status"` and stays until the next change.
- [ ] **Saving** one second after the last change, one save at a time, always with the latest version. States: "Saving…", "Saved 14:02", "Not saved. Trying again…" (every 10 seconds, and on the browser's `online` event), and for `stale` the message with a **Reload** button and no more saving. A redirect to `/login` shows "Your session has ended. Sign in in another tab, then come back here." Leaving with unsaved work asks first. The DM's page doesn't save by itself.
- [ ] **Note:** "Note for the DM (optional)", at most 1,000 characters, saved with the changes. A returned request shows the DM's note at the top.
- [ ] **Sending** saves first. With something open or broken it asks: "3 things are still open or against the rules. Send it anyway?" **Discard** asks: "Discard your changes? This can't be undone." The DM gets **Apply** instead, which shows `ChangesTable` first, and the armor class field when `movedAc` asks.
- [ ] **Sheet buttons** for the player and the DM: **Level up** (not at level 20) and **Change something**, or the request's state: **Continue your changes**, or "Waiting for the DM". Remove "and can only be filled in once the character builder is there" from the draft text.
- [ ] **Live.** On a copy with accepted characters, at 375 and 1280 pixels wide, light and dark: level up a druid, a fighter and a wizard to 4; change a species and undo it; leave and come back. **Review focus 2:** stop the server during an edit, start it again, and the work is saved. Every control has a label and works with the keyboard. No console errors.
- [ ] **Perf.** In the browser, from an input to the updated page: slowest 5% of 50 changes under 50 ms on the DM's PC.
- [ ] **The DM looks before it merges.** Screenshots, and the running app on the copy.

---

## PR 9: swaps

**You can see:** players change prepared spells and weapon masteries themselves, and the sheet shows the last swap.

**Files:** Create `src/lib/builder/swaps.ts`. Modify `src/lib/server/party/{requests,requests.test}.ts`, `src/lib/builder/builder.test.ts`, the page from PR 8 and the character page

**Produces:**
```ts
// swaps.ts
swapFields(b: Build): string[]; // 'prepared.<class>' for cleric, druid, paladin, ranger and wizard; 'options.<class>.weapon-mastery'
swapBetween(before: Build, after: Build, lookup: Lookup): { out: string[]; in: string[] } | null; // names; null: not an allowed swap
carrySwap(before: Build, after: Build, request: Build): Build;
// requests.ts
saveSwap(me: Me, characterId: string, input: { build: unknown; version: string }): { ok: true } | Refused; // version: the approved build's
latestSwap(characterId: string, lookup: Lookup): { at: Date; out: string[]; in: string[] } | null; // from the row's base and proposed
```

- [ ] **Unit, for `swaps.ts`.** Allowed: a druid's Moonbeam for Barkskin, a wizard preparing another spell from the book, a mastery, filling an empty place. Not allowed (`null`): a cantrip, a bard's prepared spell, a spell added to the wizard's book, a swap plus any other change, a swap that adds a broken rule or an open choice, no change at all. A rule that was already broken before doesn't stop a swap. `carrySwap` takes out what was taken out and adds what was added once, and leaves the request's other changes alone.
- [ ] **Unit, for `requests.ts`:**
  - `saveSwap` changes the approved build, and stores a `swap` request that is already `approved`.
  - With an open request, `base` and `proposed` get the swap too, and it can still be accepted.
  - If the carried swap gives a submitted request a new problem or open choice, its state becomes `returned`, with the DM note "Your spell or mastery swap changed this request. Check it and send it again."
  - `sendRequest` with only an allowed swap saves it as a swap and removes the request.
  - Someone else's character, and a build that isn't a swap, are refused.
- [ ] **Page:** `?mode=swap` shows only `swapFields`, starts from the approved build, and has a **Save** button instead of saving by itself. In the other modes the button says **Save** when `swapBetween` finds a swap.
- [ ] **Sheet:** the button **Swap spells or masteries** when `swapFields` isn't empty, also while a request is open. Below the spells: "Last swap, 29 December: Moonbeam for Barkskin."
- [ ] **Live.** Swap while a level-up waits for the DM, then accept it: the sheet has both. Try to post a cantrip as a swap: refused.
- [ ] **Perf.** A character page on the server: fails if the middle is more than 10 ms above PR 8.
- [ ] **The DM looks before it merges.** The button, the swap view and the line on the sheet.

---

## PR 10: the whole party, and the documents

**You can see:** the party can level up for real once the DM updates their database.

**Files:** Modify `SPEC.md`, `README.md`, `src/lib/builder/builder.test.ts`

- [ ] **Each class from 3 to 4** as a test in `builder.test.ts`: after `addLevel` and the fresh choices, `checkBuild` has no issues. Also Fighter 4 with Wizard 1, level 19 with an epic boon, and rolled hit points.
- [ ] **SPEC.md:** the class option type, feat fields, requests, swaps, the two columns, and the build plan (a character from scratch, then the D&D Beyond checklist). **README.md:** "What's in slice 5", how to level up and approve, and how to update: `npm run db:migrate`, `npm run seed:no-sample`, `npm run fill-feats`.
- [ ] **Live.** The design's full flow on a fresh copy, at 375 pixels wide: level up, leave, come back, send, return, send, swap while it waits, accept. Then all seven: accept each draft, level it to 4 with a plausible feat, and check the numbers by hand against the 2024 rules: hit points, proficiency bonus, scores, saves, save DC, spell slots, cantrips and prepared spells. Write down only whether they match. Delete the copy.
- [ ] **Perf.** Run `scripts/bench.ts` once more and put the table next to the one above.

## Known limits

From the design, plus two found while planning. Both are choices inside an invocation:

- **Pact of the Tome:** its spells stay on the character and can be removed, but the page doesn't offer new ones.
- **Lessons of the First Ones:** the origin feat it gives has no place in a build. The option has a reminder that says so.

## Not proven yet

- **The class option list.** It is from memory until PR 3 checks it against the SRD 5.2.1 document. Downloading that needs
  the DM's OK.
- **A real phone.** The live boxes use a phone-sized window.
- **Reviewers from another vendor.** pstack wants one on its panels. In Claude Code all seats are Claude models.
