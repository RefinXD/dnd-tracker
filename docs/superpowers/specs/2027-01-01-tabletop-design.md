# Tabletop: design

2027-01-01. Comes after the [character builder plan](../plans/2026-12-29-character-builder.md), at the DM's request. Its own
plan is [here](../plans/2027-01-01-tabletop.md).

## Why

The party plays mostly online, and uses D&D Beyond's virtual tabletop for maps and fights. The builds already live here.
With a tabletop here too, a fight needs one site, and a character's hit points sit next to the rest of their numbers.

**Done means:**

- The DM uploads a map, lines up a grid, places monsters, covers what's secret and opens the map for everyone.
- Players move their own character, and everyone sees it land within half a second on a normal connection.
- A player sees their own hit points. Only the DM sees a monster's.
- Nothing about a hidden monster reaches a player's browser.
- The party plays one whole session on it.

## What the DM decided

| Question | Answer |
| --- | --- |
| Replace D&D Beyond? | Yes, for maps and fights. The checklist for updating D&D Beyond sheets stays as it is |
| Where is it used? | On laptops, online and in person. Phones aren't designed for |
| How many maps? | As many as the DM likes, one live at a time |
| What goes on a map? | Party characters linked to their sheets, and monsters the DM types in. Picking from the open data's monsters comes next |
| Who sees hit points? | A character's: its player and the DM. A monster's: the DM. An optional "Bloodied" hint |
| What happens at 0 hit points? | A character falls unconscious, which ends concentration. Coming back above 0 wakes them |
| Who moves what? | Players their own character and any token handed to them, the DM everything. A lock stops all players. No turns |
| Grid | Square, 5 ft cells, optional per map. A diagonal step counts as two squares. Speed is never enforced |
| Fog | Covered and revealed by hand, the same for everyone |
| Rests | The DM has a long rest button for the whole party |
| Extras | Ping and ruler |

## What people see

There is a **Tabletop** link in the header for everyone. The map fills the window, with a side panel on the right.

### Maps

- The DM has a list of maps: add, rename, open for the party, close and delete. Only the DM sees the list, so names of maps
  can't give anything away.
- **A new map** is an image (PNG, JPEG or WebP, up to 20 MB). It starts fully covered, and not live.
- **Grid:** the DM sets the size of a cell and shifts the grid until it matches the picture. It can be switched off. The cell
  size stays then, because it's also the scale for distances and token sizes.
- **Preparing** happens in private, also while another map is live.
- **Opening a map** makes it the live one. The first time, every accepted character appears at the party's starting spot, which
  the DM can move. After that the map remembers where they stood. The DM can take a character off a map and put it back.
- **Without a live map,** players see "The DM hasn't opened a map yet."
- **Deleting** asks first. It removes the map's tokens, fog and image, never a character.

### Tokens

- **Look:** a coloured circle with initials, or with a picture (up to 2 MB). A player sets their own character's picture, the
  DM any picture.
- **Size:** Tiny is half a cell, Small and Medium 1×1, Large 2×2, Huge 3×3, Gargantuan 4×4. Characters are Medium unless the DM
  changes it.
- **Moving:** drag it. It snaps when the grid is on. While dragging, you see the distance. Others see it land with a short
  animation. If two people move the same token, the last move counts.
- **Monsters** have a name, maximum hit points, size and notes, and optionally another name for players. Without one, players see
  the real name.
- **Copies** are numbered: Goblin 1, Goblin 2. A token can be copied to the same map or another one.
- **Handing over:** the DM can give any token to a player, for a pet, a summoned creature, or a character whose player is
  away. That player then moves it, and sees and changes its hit points.
- **At 0 hit points** a token goes grey with a cross, for everyone. The DM removes it when they like. A character also falls
  unconscious, see [Hit points](#hit-points).

Clicking a token opens the side panel:

| Who | Token | What it shows |
| --- | --- | --- |
| Player | Theirs, or handed to them | Hit points to change. For a character also armor class, speed and a link to the sheet |
| Player | Any other | Name and picture |
| DM | Character | The same as its player, and hide, size, who controls it, take off the map |
| DM | Monster | Hit points, both names, size, notes, who controls it, hide, copy, delete |

### Hit points

- **Damage** and **Heal** take a number. Damage uses up temporary hit points first. Healing stops at the maximum, damage at 0.
- **Temporary hit points** are a separate number, and a new number replaces the old one.
- **A character's hit points** belong to the character. They go along to the next map and session, and show on the character
  sheet to its player and the DM. Maximum hit points stay visible to the party, as today.
- **A monster's hit points** belong to its token.
- **A character at 0** gets the condition Unconscious, on the sheet too, and stops concentrating. Healing or a long rest that brings them
  above 0 takes it off. Temporary hit points don't. They are still prone by the rules, which the page says. Death saves come later.
- **Long rest** asks first, then gives every accepted character a long rest.
- **Bloodied:** a switch for the DM, off by default. When on, players see it on monsters at half their hit points or less.

### Fog

- **Tools:** a rectangle and a brush, each to reveal or to cover, and **Reveal all**, **Cover all** and **Undo**. They don't
  follow the grid.
- **Players** see covered parts as solid. The DM sees them dimmed.
- **Monsters under fog** are hidden from players. A monster counts as covered while the middle of its token is.
- **Hide** works on any token, also where the map is revealed. Whoever controls the token still sees it, dimmed.
- **Characters and handed-over tokens** are always visible to the party, unless the DM hides them. They can move into fog, which stays
  covered until the DM reveals it.
- **View as player** shows the DM exactly what the party gets.

### Ping and ruler

- **Ping:** hold the mouse still on a spot. Everyone sees a ring there for a few seconds, with who made it.
- **Ruler:** drag from one spot to another. Only you see it.

## Rules it follows

| What | Rule |
| --- | --- |
| Distance with a grid | (cells across + cells down) × 5 ft, so one diagonal step is 10 ft |
| Distance without a grid | Straight line, by the map's scale, rounded to a whole foot |
| Bloodied | Hit points above 0, and at half the maximum or less |
| Movement lock | Stops players, also with handed-over tokens. Never the DM |

The diagonal is the DM's own rule. The 2024 rules count it as 5 ft.

## Together with "Keeping track"

The [equipment and actions design](2026-12-30-equipment-and-actions-design.md) leaves hit points in D&D Beyond. This design
changes that. Its PR C adds rests, conditions and a `characters.play` column, and is done before the tabletop starts. Hit
points join that column rather than getting a second home:

- **`Play`** gets `hurt` (hit points lost) and `temp`. Current hit points are the maximum minus `hurt`. A level-up then raises
  both, and a character that was never hurt needs no data.
- **`Step`** gets damage, heal and temporary hit points. A long rest clears both numbers, and **Undo** brings them back. Damage that
  arrives twice counts once.
- **One long rest:** the party button takes PR C's long rest step for each character. It also gives back spell slots and uses, as
  the button on the sheet does.
- **Privacy:** PR C shows a character's play state to everyone who can see the sheet. Hit points are left out for everyone but
  the player, the DM, and a player the character's token was handed to. So is what **Undo** keeps, since that holds them too.
- **A player with a handed-over token** changes its hit points, and nothing else on that sheet.
- **Conditions** on tokens, in the next step, come from the same place.

## How it's built

| Live updates | Trade-off |
| --- | --- |
| **Server-sent events, and normal requests for changes (picked)** | No new dependency. The browser reconnects by itself. Goes through the same sign-in and proxies as the pages |
| WebSockets | Two-way, but needs a library, a custom server around SvelteKit and its own sign-in check. Only worth it for showing drags live |
| Asking every second | Simplest, but slow to look at, and every player asks all evening |

- **One view per person.** `viewFor(me, state)`, a pure function in `src/lib/tabletop/view.ts`, gives what one person may see of
  the live map. The page, the event stream and **View as player** all use it, so there's one place that keeps secrets. Players
  never get private names, notes, a monster's numbers, hidden tokens, or anything of a map that isn't live. The only exception is
  a token they control: they get it when it's hidden, and its hit points.
- **The stream** sends the whole view after each change, and right after connecting. Someone who lost their connection is up to
  date at once, with nothing to replay. The fog is sent only when it changed.
- **Sign-out:** the stream checks the session again before sending, so a removed player stops getting updates.
- **Stopping the app** closes the streams first. Otherwise a restart waits up to 30 seconds for them.
- **One process:** the list of open streams is in memory. That fits how the app runs, on one server with one database file.
- **Changes** go to the server as one small step each (move, damage, reveal). The server checks who is asking, saves it, then
  sends the new views. A refused move puts the token back, with the reason.
- **Fog** is a black-and-white picture of at most 512 cells along the long side, stored with the map. Its size doesn't grow with
  use, and the server can look up whether a token is covered. Edges are smoothed on screen. **Undo** keeps the last 20 steps in
  memory, until a restart.
- **Positions** are in pixels of the map's image, so they don't depend on zoom or window size.
- **Drawing:** the image, tokens as page elements, and the fog on a canvas. No drawing library.

### Data

| Table | Holds |
| --- | --- |
| `maps` (new) | Campaign, name, image, width and height, grid (on, cell size, shift), starting spot, fog, opened before |
| `tokens` (new) | Map, character or none, name, name for players, size, position, colour, picture, hidden, who controls it, and for monsters: maximum, `hurt`, `temp`, notes |
| `images` (new) | Campaign, kind, file type, size, who uploaded it |
| `campaigns` | The live map. In its options: movement lock, Bloodied |
| `characters` | Its picture. Hit points go in `play` |

Removing a player leaves their tokens to the DM. Deleting a character removes its tokens.

### Images

- **Files** go in `images/` next to the database, under a random name. Three functions (save, read, delete) in
  `src/lib/server/images.ts` are the only code that knows this, so online object storage can replace it later.
- **Checks:** the server looks at the start of the file, not its name, and sends it back with that type and `nosniff`. Every
  image needs sign-in. A map's image is sent to players only while that map is live.
- **Upload limit:** SvelteKit's server refuses anything above 512 KB today. `BODY_SIZE_LIMIT` goes to 21 MB, in
  `.env.example`, `docker-compose.yml` and the README's Funnel section. The upload checks the exact limits itself.
- **Backups:** `scripts/backup.ts` and `scripts/backup.sh` copy images that aren't in the backup yet. There is one copy of each,
  not 14. Images deleted here stay in the backup, because an older database copy may still need them.

## What we accept

- **The covered map isn't secret from a determined player.** Fog is drawn in the browser, so someone with developer tools can
  open the whole image. Hidden monsters aren't in it, unless they're drawn on the map itself.
- **Numbers can hint.** A player who sees Goblin 1 and Goblin 4 can guess there are more.

## The steps

| Step | You can use | Waits for |
| --- | --- | --- |
| T1 | Maps: upload, grid, open and close. Images in the backup | The builder plan's PR 10 |
| T2 | Tokens, live movement, distance, handing over, the lock | T1 |
| T3 | Fog, hiding, View as player | T2 |
| T4 | Hit points, long rest, Bloodied, the cross at 0 | T2 |
| T5 | Ping and ruler | T2 |

T1 to T5 together are the first version. They start when the builder plan is finished. PRs 9 and 10 are left. Until
T3, an open map shows everything on it, so the party keeps playing in D&D Beyond. `SPEC.md` changes with T1, where it says
D&D Beyond stays the tabletop.

**Next,** each with its own design: picking monsters from the open data (341, with hit points, armor class and size), then
initiative and conditions, then dice with saves, damage and death saves.

**Later:** a split party on two maps, spell areas, drawing on the map, phones, online object storage, fog by line of sight.

## How we know it works

- **Secrets:** tests for `viewFor` with a hidden monster, one under fog, a private name, notes, hit points of each kind and a map
  that isn't live. Each checks that the text sent to a player doesn't contain it anywhere.
- **Permissions:** a test for each step as the DM, the token's player, another player, and with the lock on.
- **Numbers:** tests for distance, hit points, size and position on the grid, and whether a token is covered.
- **At 0:** tests that a character falls unconscious and stops concentrating, and wakes up when healed.
- **Live:** two browsers, a DM and a player. A move shows in the other within half a second. After the connection drops, the player
  catches up without reloading.
- **Through the funnel:** the same with the public address, since a proxy can hold back a stream. T2 checks this first,
  because the choice of live updates depends on it. It also checks that a restart doesn't hang on open streams.
- **Backup:** restore one to an empty folder, and see the map with its image.
