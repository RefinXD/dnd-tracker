# Equipment and actions: design

2026-12-30. Approved by the DM. PRs A, B, C and D join the
[builder plan](../plans/2026-12-29-character-builder.md). PR D, what items do, was added the same day at the DM's request.

## Why

At the table a player needs to know what they can do on their turn. The sheet shows scores, spells and a block of
equipment text, and leaves the player to work out the rest.

**Done means:**

- A player sees every attack with its number to hit and its damage, and their other actions, on their own sheet.
- They change what they carry and wear themselves, and armor class follows right away.
- They tick off spell slots and uses as they spend them, and see their conditions. The DM sees the same within seconds.
- Nobody's numbers change on the day this goes live.

## What the DM decided

| Question | Answer |
| --- | --- |
| Who edits equipment? | The character's player, and the DM. No approval |
| When does armor class change? | Right away, when armor or a shield goes on or off |
| How is it built? | Equipment list first, then the actions, beside PRs 5 and 6. Then keeping track |
| What is tracked in play? | Uses left, spell slots spent, conditions and concentration. Hit points stay in D&D Beyond |

## What people see

### The equipment list (PR A)

It replaces the equipment text on the character page.

```
Equipment                                        [Add something]
  [x] Chain Mail          worn      16
  [x] Shield              worn      +2
  [x] Longsword, +1       in use
  [ ] Javelin × 5
      Rope
      Torch × 10
Money and other notes:  40 gp

30 December: put on Chain Mail. Armor class 14 → 18.
```

- **Add something** searches the library's equipment and magic items. Anything else can be added by name.
- **Each item** has a number, and weapons, armor and shields a bonus from +1 to +3. A magic item can be marked as a kind of
  weapon or armor: a Staff of Power counts as a Quarterstaff.
- **The tick** says "worn" for armor and shields, and "in use" for weapons. Only ticked weapons show under Actions.
- **One suit of armor at a time.** Putting one on takes the other off, and the page says so.
- **The last line** shows the latest change to armor class, with its date. Everyone who can see the sheet sees it. This is
  how the DM notices a change nobody asked about.
- **Drafts** show the list but can't change it, since the DM is still comparing them with D&D Beyond. It opens when the
  character is accepted. After that it stays open, also while a level-up waits for the DM.

### Armor class (PR A)

- It is always calculated: what is worn, Dexterity, class features, feats and bonuses. The sheet says how: "Chain Mail 16,
  shield 2".
- The number the DM confirmed by hand goes away. For anything the app can't know, such as a Ring of Protection, the DM has a
  field **Other armor class bonus**.
- Two rules are added, because nobody checks the number any more: **Defense** gives +1 while wearing armor, and **Medium
  Armor Master** counts up to 3 Dexterity in medium armor.
- **A shield without training** adds nothing, as the rules say.
- **Reminders, never a block:** armor the character isn't trained with (disadvantage, and no spellcasting), such a shield, and
  heavy armor without the Strength for it (speed 10 feet lower, which the sheet applies).

### Actions (PR B)

A section above the skills, on everyone's sheet.

```
Actions
  Attacks                         To hit   Damage
    Longsword, +1                 +6       1d8+4 slashing   (1d10+4 with two hands) · Sap
    Javelin                       +5       1d6+3 piercing   30/120 ft. · Slow
    Fire Bolt                     +5       1d10 fire        120 ft.
    Unarmed strike                +5       4 bludgeoning
  Action         Magic Missile, Sleep, Lay on Hands …
  Bonus action   Second Wind, Misty Step …
  Reaction       Opportunity attack, Shield …
  ▸ Actions everyone has   Dash, Disengage, Dodge, Help, Hide, …
```

- **Spells** open in the side window, as on the rest of the sheet. A wizard sees only prepared spells here.
- **Class features, feats and species traits** show their text when opened.
- On a phone, each attack is a block with its numbers under the name.

### What items do (PR D)

PR B shows an item under Actions only when the DM added that item, and only as one line with the item's name. No item from
the free rules shows up. PR D changes that.

```
  Action         Throw the staff · Staff of the Python
                   It becomes a Giant Constrictor Snake within 10 feet
  Bonus action   Turn the snake back · Staff of the Python
                   Then not again for 1 hour
```

- **Several actions for one item,** at most six. Each has a name, a kind (action, bonus action or reaction) and a short line of
  text in our own words. Opening one shows the item's own text, as now.
- **The free rules' items come filled in:** magic items, and ordinary gear such as Acid, Oil and the Healer's Kit. Only what
  its carrier does on a turn. What someone else does to get out of a Net isn't listed.
- **The DM can change the actions of any item,** also one from the free rules, whose other rules stay locked. The DM's list
  replaces the one from the free rules, and an update of the free rules leaves it alone. One button brings the original back.
- **Who sees it:** everyone who can see the sheet of a character who carries the item. It needs a library entry: an item that was
  only typed in by name has no actions.
- **Players** can fill in actions when they suggest an item. The DM approves it, as with every suggestion.

### Keeping track (PR C)

```
Conditions      [Poisoned x]  [Exhaustion 1 - +]  [Add]       [Short rest] [Long rest]
Concentrating   Bless [End]     Taking damage: Constitution save +2, DC 10 or half the damage

  Attacks    Poisoned: disadvantage on attack rolls
  Bonus action
    Second Wind        [x] [ ]
  Action
    Lay on Hands       10 of 15   [-] [+]

Spell slots
  1st level            [x] [x] [ ] [ ]
```

- **Spell slots and uses** are boxes. Tap one to spend it, tap it again to get it back. Pools such as Lay on Hands are a
  number with minus and plus. Pact slots are separate, since they come back on a short rest.
- **Conditions:** the 15 from the rules, with their text when opened. Exhaustion has levels 1 to 6. The player and the DM can
  both add and remove them.
- **Concentration:** the player picks one of their concentration spells, or taps **Concentrate** in that spell's line. A new
  one replaces the old one, and the page says which ended. It ends by itself on a long rest, and with a condition that stops the
  character from acting: Incapacitated, Paralyzed, Petrified, Stunned or Unconscious. Next to it stands the saving throw for
  taking damage, "with advantage" for War Caster or Eldritch Mind.
- **What a condition does** is a note next to what it affects. It never changes a number on the sheet, so nobody has to
  wonder whether it's already counted.
- **Short rest and Long rest** give back what the rules say: all, or only one use, as with Rage and Second Wind on a short
  rest. A long rest also takes off one level of exhaustion and ends concentration. Other conditions stay. **Undo** puts
  it all back.
- **Something else to track:** a name, a number, and when it comes back. For a magic item's charges, or a feature that isn't in
  the free rules.
- **Who:** the character's player and the DM change it. Everyone who can see the sheet sees it. Accepted characters only.
- **Both looking at once:** the page asks for changes every 10 seconds while it's on screen, and when someone comes back to it.

## How the numbers are made

| What | Rule |
| --- | --- |
| Score for a weapon | Strength; Dexterity for ranged; the better of the two for finesse and for monk weapons |
| To hit | Score, proficiency bonus if proficient, the item's bonus, +2 with a ranged weapon for Archery |
| Damage | The weapon's dice, score, the item's bonus. Monk weapons and unarmed strikes use the Martial Arts die if it's better |
| Extra Attack | "2 attacks" in the heading of the list, from the level that gives it |
| Mastery | Shown only for a weapon the character has mastered |
| Damage cantrips | Spell attack or save DC, with the dice for the character's level (5, 11 and 17) |
| Agonizing Blast | Adds Charisma to the cantrip named in the option, as in "Agonizing Blast (Eldritch Blast)". Without a name it's a reminder |
| Shield and a two-handed weapon | Both stay listed, with "needs both hands" on the weapon |

Anything that depends on the moment is a short note, never part of a number: Dueling, Sneak Attack, Rage, Great Weapon
Fighting.

## How it's built

| Option | Trade-off |
| --- | --- |
| **A list beside the approved character (picked)** | Tested on a copy: no version, sheet or review changes. Level-ups can't lose it |
| Inside the approved character | Every edit gives it a new version, so a draft the DM is looking at counts as changed. The builder drops what it doesn't know |
| Read the text each time | Finds the weapons, but can't tell what is worn, and four of seven characters carry armor or a shield they don't use |

- **`characters.items`**, a new JSON column, holds the list. **`characters.ac_change`** holds the latest armor class line.
  The old equipment text stays for money and other notes.
- **`wear(build, items, lookup)`**, a pure function in `src/lib/rules/gear.ts`, gives the build with the armor and shield from
  the list. Every page goes through it before calculating, so there is one place that decides what is worn. It never saves
  its result, and versions are always taken from the stored build.
- **`actionsFor(build, items, lookup)`**, a pure function in `src/lib/rules/actions.ts`, gives the attacks and the lists.
- **Library data:** damage, two-handed damage and range on weapons, and the Strength that armor needs, from the open data. The
  dice of damage cantrips too. An action type on class features, feats and species traits, in a file of our own like
  `scripts/spell-tags.ts`.
- **Library form:** weapon and armor fields for equipment and magic items. Today, saving a homebrew weapon would drop its
  numbers. Subclass features get an action type, so the DM can add the ones the free rules don't have.
- **In use:** a library entry that someone carries can't be deleted, with their name in the message.
- **`characters.play`**, another JSON column, holds only what is spent, the conditions, the spell being concentrated on
  and the player's own counters. How many
  there are always comes from the approved character. A level-up then adds a slot by itself, and what was spent stays spent.
- **`resourcesOf(build, lookup)`**, a pure function in `src/lib/rules/resources.ts`, gives each thing with uses: how many, and
  what a short and a long rest give back. Its table covers all 12 classes, their free subclasses, and the species and feats
  with a limited use. The open data has the counts per level for eight classes. The rest, such as Bardic Inspiration and
  Lay on Hands, are in our own table, checked against the rules text.
- **A tap** says "from 1 spent to 2". If someone else changed it first, nothing is saved and the page shows the new number. A
  bad connection then can't spend a slot twice.
- **A failed tap** goes back to how it was, with "Not saved. Try again."
- **Changing it:** each click is one small change on the server, which reads the list again first. Only the character's player
  and the DM get through.

## Going live

`npm run read-equipment`, once, after `db:migrate` and the seed:

- It turns each line of text into an item. What it doesn't recognise stays as an item with only a name.
- It ticks the armor and shield the character has now, and every weapon. Players untick what they don't use.
- It stops, and changes nothing, if any character's armor class would come out different. Today all seven confirmed numbers
  already equal the calculated ones.
- A later import of a new character goes through the same reading.

## Changes to the builder plan

| PR | Change |
| --- | --- |
| 5 | Drops the armor section, and the fields `armor` and `shield`, from the choices. Armor is changed in the equipment list |
| 6 | `movedAc`, the reason `needs-ac` and every `ac` argument go. Its migration comes after PR A's |
| 7 | No armor class field on the review. Its numbers use what is worn now |
| 8 | No armor class field on **Apply**, and no armor section on the page |
| 10 | The whole-party check also compares the attacks and the number of uses. `SPEC.md` no longer lists spent slots and inventory as left out |

Order: **5 beside A, 6 beside B, 7, D, 8 beside C, 9, 10.** A comes before 6, and 6 before C, because they change the database.
B comes before 7 because both change the character page. C has its own files and address, and adds one line to that page.
D comes before C because both change the action list.

## How we know it works

- **The attack tables:** the seven D&D Beyond PDFs list 15 weapon rows. A trial from today's text matched 13. All 15 have to
  match: the other two are a monk's dagger (Martial Arts die) and a magic staff.
- **Armor class** is the same for all seven before and after `read-equipment`.
- **Uses and rests:** a test for each class at levels 1, 3, 5, 11 and 20, with the numbers from the 2024 class tables.
- **Concentration:** a new spell ends the old one, and Stunned ends it. Poisoned doesn't.
- **Two browsers at once,** as the DM and the player: both spend the same slot, and it's spent once. A condition the DM adds
  shows on the player's page within 10 seconds.
- The PDFs stay on the DM's PC. The tests in git use made-up characters.
- The DM looks at all four PRs before merging.

## Not in this version

- Current hit points, hit dice and death saves: the party keeps those in D&D Beyond's virtual tabletop.
- Rolling dice, and spending a slot by itself when a spell is opened.
- Weight, cost and buying things.
- Attunement, and what a magic item does beyond its bonus, its actions and its charges. The DM's bonus field covers armor class.
- Creatures: a Staff of the Python shows how it's used, not the snake's numbers.
- Waiting times other than a rest: "not again for 1 hour" is a line of text, and PR C's counters come back on a rest.
- Short-lived armor class, such as Mage Armor or the Shield spell.
- Action types for subclasses that aren't in the free rules, until the DM adds those features. Two characters have one.
