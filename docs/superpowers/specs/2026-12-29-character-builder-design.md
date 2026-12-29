# Character builder: design

2026-12-29. Approved by the DM. Builds on [SPEC.md](../../../SPEC.md), the
[2024 rules and party import](2026-12-28-2024-rules-and-import-design.md) and
[players settle their own drafts](2026-12-28-player-settles-draft-design.md).

Decisions marked **(DM)** were made by the DM. The rest were proposals, approved with this document.

## Why

The party's seven characters are in the app at level 3. Once they are accepted, nothing about them can change: no
level-up, no fixing a mistake, no swapping a spell. This gives players one page to change an accepted character, mostly
to level up, with the DM approving the result.

**Done means:** each of the seven can go from level 3 to level 4 in the app, feat included, and end up with the right
numbers on the approved sheet.

## Goals

- Change any choice on an accepted character, or add a level. **(DM)**
- Rules, options and numbers update as the player chooses, without saving first. **(DM)**
- The DM sees every difference, then accepts it or returns it with a note. **(DM)**
- Choices that change after a long rest skip the DM. **(DM)**

## Not in this piece

- A character from scratch. **(DM)** The page is built so that this can be added later.
- The D&D Beyond checklist.
- Editing the name, notes and equipment text, and attuned items.
- Turning multiclassing off for the campaign.

**It would be a failure if** a pick disappeared without the player being told, a player could approve their own broken
rule, or accepting a request undid something that changed in the meantime.

## Approaches

| Option | Trade-off |
| --- | --- |
| **One page that checks as they choose (picked by the DM)** | A new page. It loads the library's options up front, about 120 KB uncompressed. The server checks everything again |
| Extend the form for imported drafts | Least new work, but the player has to save to see what a choice opens up |
| Separate pages for level-up and changes | The shortest level-up page, but the same choices get built and tested twice |

The form for imported drafts stays as it is until the seven imports are done.

## What people see

### On the character's sheet

The character's player and the DM get these buttons on an accepted character:

| Button | What it does |
| --- | --- |
| **Level up** | Opens the page with one level added. Hidden at level 20 |
| **Change something** | Opens the page with the build as it is |
| **Swap spells or masteries** | Opens only the choices that change after a long rest. Shown if the character has any |

If a request is already open, the first two are replaced by its state: **Continue your changes**, or "Waiting for the DM".

### The page

```
Mira: level 3 → 4                              2 of 3 chosen
Take the level in  (•) Druid 4   ( ) another class…

NEW   Feat                      [War Caster          v]
        Raises                  (•) Wis  ( ) Int  ( ) Cha
NEW   Cantrips                  3 of 3 chosen
NEW   Prepared spells           6 of 7 chosen      ← open

Everything else                                     show ▸

HP 24 → 31    Wisdom 16 → 17    Prepared spells 6 → 7
[ Send to the DM ]   Saved 14:02   Discard
```

(A made-up character.)

- Sections, in order: classes and levels, feats, spells, skills and expertise, class options, species and background,
  ability scores, armor and shield.
- In a level-up, sections with something new or open come first and are marked **New**. The others are folded under
  "Everything else". With **Change something**, all sections are open to browse and none is marked.
- A bar keeps the changed numbers in view, old and new.
- Broken rules and open choices show next to the choice they belong to, and in a list above the send button.
- **Level up** adds the level to the only class. With more than one class, or to start a new one, the player picks at
  the top. **Change something** can also set any class's level, and add or remove a class.
- Hit points use the character's current method. For a rolled one, each new level asks for the roll.
- The work is saved as a draft about a second after each change, so the player can leave and come back.
- The page needs JavaScript. It has to work well on a phone.

### When a choice affects others

- A pick that still has a place but breaks a rule stays, marked with the reason. For example: a feat whose prerequisite
  is no longer met.
- A pick whose place is gone is removed, and the page says so: "Removed: Alert, because Dwarf gives no origin feat."
  The same message has **Undo**, which takes back the change that caused it.

### Sending

- The player can add a note, at most 1,000 characters.
- With something still open or broken, the page says so and asks before sending, as the draft form does.
- With no changes, there is nothing to send.
- If the only changes are allowed swaps, the button says **Save** and the DM is skipped.

### For the DM

- The home page lists requests waiting for the DM with the imported drafts, newest first, with "level 3 → 4" or
  "changes".
- The request shows the player's note, every choice and number before and after, broken rules, and what's still open.
- Broken rules can be allowed with a reason, as on drafts. The DM can accept once each one is fixed or allowed. Open
  choices don't block it; they stay listed on the character.
- **Return** needs a note. The player edits the same request and sends it again.
- **Armor class:** all seven have a confirmed number from D&D Beyond. If that number equals what the app calculated, it
  moves along with the changes. If not, the request says so and the DM types the new number when accepting.
- The DM can use the same page on any character. Their changes apply when they save, after the same before and after.
  They have to resolve or allow broken rules first.

## Swaps that skip the DM

**(DM)** These save straight to the approved sheet:

| Class | Can swap |
| --- | --- |
| Cleric, druid, paladin, ranger | Prepared spells |
| Wizard | Which spells in the spellbook are prepared |
| Barbarian, fighter, paladin, ranger, rogue | Weapon masteries |

- The server compares the builds. If anything else is different, or the swap adds a broken rule or an open choice, it
  isn't saved as a swap.
- The app doesn't know when a long rest happened, so it doesn't check how many spells a paladin or ranger swapped.
- Filling an empty place in one of these lists counts as a swap.
- The sheet shows the latest one: "Last swap, 29 December: Moonbeam for Barkskin." Every swap is
  kept in the database.

**While a request is open,** a swap changes the sheet and is carried into the request: what was taken out is taken out
there, and what was added is added, if it isn't there yet. The build the request started from gets the same swap, so it
can still be accepted. If that leaves a request the DM already has with a new broken
rule or open choice, it goes back to the player with an explanation.

## Requests

One open request per character. It uses the states that exist:

| State | Who can change it | What can happen |
| --- | --- | --- |
| `draft` | Player | Send, discard |
| `submitted` | Nobody | DM accepts or returns it, player takes it back |
| `returned` | Player | Send again, discard |
| `approved` | Nobody | Kept as history |

- `kind` is `level-up` if the total level went up, otherwise `fix`. Swaps get the new kind `swap`, already approved.
- Only the DM and the character's player can see a request. The rest of the party sees the approved sheet.
- The DM can discard an open request too, so a forgotten draft or a removed player never blocks a character. Giving the
  character to another player isn't possible while a request is open.
- Accepting checks that the request is the one the DM looked at, and that the approved build is still the one it started
  from. Otherwise the DM is asked to look again.
- While a request is open, the DM can't change the approved sheet, and that includes allowing a rule on it. They can
  allow rules on the request. Otherwise the request would no longer match the build it started from.
- Discarding deletes the request, after a confirmation.

**What the server doesn't take from the page:** allowed rules, fixed bonuses, the name, and the confirmed armor class.
It keeps its own. Everything else is read field by field: known fields only, ids that exist in the library, sensible
sizes. A page opened in two tabs can't overwrite newer work: saving names the version it started from.

## What's missing in the library

The page can only offer what the library records. Four things are missing:

| Missing | Today | Change |
| --- | --- | --- |
| Which score a feat raises | 33 of 42 general feats don't say. The checker accepts +1 to anything, or nothing | A feat records the scores to choose from. A missing choice becomes "to settle". A feat with a fixed +1 offers no second one |
| Choices inside a feat | Only skills | See below |
| Weapon masteries | In the text of 38 weapons, not as data | The seed records the mastery on each weapon |
| Eldritch Invocations and Metamagic | Not in the open data at all | A new entry type, **class option** |

**Inside a feat,** an entry can say that:

- it gives proficiency in saving throws with the raised score (Resilient);
- it gives expertise in one skill the character is proficient in (Skill Expert);
- it gives proficiency in one skill from a list, or expertise if the character already has it (Keen Mind, Observant);
- the player picks spells, by level and by school or ritual. The number is fixed, or the proficiency bonus (Fey Touched,
  Shadow Touched, Ritual Caster);
- it adds a weapon mastery (Weapon Master).

Anything else a feat asks, such as Elemental Adept's damage type, goes in a short text on the feat. The sheet shows it.

**Filling it in.** The one free-rules feat gets its scores from the seed, and epic boons raise any score. The other 32 are
the DM's own entries, so a one-time script fills them from a private file in `characters/`, and the library form gets the
new fields. Until a feat has its scores, the page offers all six and the DM sees a reminder to check it.

**Class options** have a class, a group (invocation or Metamagic), a minimum class level, another option they need, and
whether they can be taken twice. They are seeded from the text of the SRD 5.2.1, typed into the project like the other
gaps in the open data. The DM can add more in the library. Any other prerequisite, such as knowing a certain kind of
cantrip, is a reminder for the DM. Primal Order and Divine Order have two choices each, so those are a fixed list.

Builds keep storing these choices by name, as they do now. So the library's check for entries in use has to look for
class options by name, and a stored name that isn't in the library stays on the character, marked as not found.

**Which weapons are offered for masteries:** melee weapons for a barbarian; simple weapons, and martial ones that are
light or finesse, for a rogue; all for the others. The party's five stored masteries all match a weapon in the library.

## Under the hood

**Data.** One migration adds two columns to `change_requests`: `base`, the approved build a request started from, and
`player_note`. Nothing existing changes. `npm run db:migrate`, then `npm run seed:no-sample` for the new library data.

**Code to reuse.** The rules checker and calculator can run in the browser as they are. The code that works out legal options and
describes changes has no database in it, but sits in the server folder and covers only what imports leave open:

| Now | What it needs |
| --- | --- |
| `openPoints` and `applyAnswers` in `settle.ts` | Stay for imported drafts. The parts that list legal spells, feats, skills and bonus splits move to `src/lib/builder/`, shared by both |
| `buildChanges` in `settle.ts` | Moves too. It has to cover every choice: level-up feats and raised scores, expertise, class options, species, background, levels, armor |
| `listParty` in `store.ts` | Reads imports only. Open requests are read beside it |
| `usesOf` in the library's `store.ts` | Finished requests must not stop an entry from being deleted, only open ones |

**New parts,** each testable without a database or a page:

- *Choices:* a build and the library in; the sections, legal options, counts and problems out.
- *Edits:* a build and one change in; the new build and what was removed out.
- *Swaps:* two builds in; whether it's an allowed swap out. Also carries a swap into a request.
- *Reading:* whatever the page sent in; a clean build or a refusal out.

The page is at `/characters/[id]/change`. It saves with form posts, so SvelteKit's origin check covers it.

**An imported character may not know which scores got the background's bonuses.** Its scores then include them, and the
page has to handle that as the draft form does.

## Known limits

- Eldritch Knight and Arcane Trickster: spells are offered from the wizard list, but the app has no number to count to.
- Circle of the Land's spells depend on the land picked after a rest, and aren't tracked.
- Blessed Warrior and Druidic Warrior replace a Fighting Style. The DM can add them as Fighting Style feats.
- Prerequisites such as "medium armor" stay a reminder for the DM.

## Checks

- Unit tests for the four new parts, and for every new library field in the checker and calculator.
- Every class from level 3 to 4 with made-up characters. Also: a second class, level 19 with an epic boon, a wizard's
  spellbook, rolled hit points, and changing species and class.
- Server tests: a player can't open or change someone else's request, slip in an allowed rule, or save a cantrip as a
  swap. Accepting an old version is refused.
- The full flow in the running app on a copy of the database, on a phone-sized screen: level up, leave, come back, send,
  return, send, swap while it waits, accept.
- All seven on that copy, from level 3 to 4, with the new numbers checked by hand.

## Order of work

Each step works on its own:

1. **Library:** feat scores and choices, weapon masteries, class options, in the checker, seed and form.
2. **Shared parts:** choices, edits, reading, and before and after.
3. **Requests:** the migration, saving, sending, returning and accepting.
4. **The page,** for level-ups and changes, and the DM's side.
5. **Swaps.**

SPEC.md and the README change along: this replaces slice 7 and most of slices 5 and 6. What's left of those is a
character from scratch and the D&D Beyond checklist.

## Left to the builder

File names inside `src/lib/builder/`, wording, and layout within the current style.
