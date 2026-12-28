# Campaign character platform spec

2026-12-15

## Summary

A self-hosted web app becomes the source of truth for each player character's build in a 2014 5e campaign. It checks choices against the rules, calculates the core numbers, and routes every build change through DM approval. D&D Beyond stays the VTT: after each approval the app produces a checklist to bring the D&D Beyond sheet in line.

- **Why:** D&D Beyond only offers non-SRD feats, subclasses and spells if they are bought, and it has no homebrew classes.
- **In v1:** content library, characters, rules checker and calculator, approval flow, D&D Beyond checklist, email and password login, Docker deploy.
- **Not in v1:** live play state (current HP, spent slots, inventory, gold), dice rolling, a VTT, the initiative tracker, more than one campaign.

## Content library

The app ships with SRD 5.1 content and grows one structured entry at a time; no text from dnd5e.wikidot.com is copied in.

| Source | What is stored | Who adds it |
| --- | --- | --- |
| SRD 5.1 (open licence) | Full text: classes and their features, the SRD subclass per class, races, backgrounds, feats, spells, equipment, magic items | Seed script, from the open 5e-database JSON |
| Any other source | Structured fields plus a link to its wikidot page | DM directly; players by suggestion, DM approves |

A structured entry holds:

- Name, type (class feature, subclass, subclass feature, feat, spell, race, subrace, background, magic item, equipment), source book
- Level, and for spells: school, casting time, range, components, duration, concentration, ritual
- Which classes or subclasses can take it
- Prerequisites the checker can test: minimum ability score, level, class, spellcasting ability, proficiency
- Numeric effects the calculator uses: ability score increase, AC bonus, save or skill bonus, extra proficiency, speed
- A one-line summary in the DM's own words
- wikidot URL for the full rules text

Each entry also carries a **homebrew in D&D Beyond** flag, set once the DM has recreated it as campaign homebrew there.

## Characters and rules

The checker only offers legal choices and blocks submission while any rule fails; the calculator derives the numbers that follow mechanically from the build.

**Stored per character:** race and subrace, background, class levels (one row per class, in the order taken), subclass per class, ability scores with the generation method, choices made at each level (ASI or feat, skills, expertise, fighting style, invocations, metamagic and similar), spells known or prepared per class, armor, shield, attuned items, and free-edit notes, backstory and equipment.

| Rule | Checker behaviour |
| --- | --- |
| Ability generation | Any method, recorded. Point buy: 27 points, scores 8 to 15 before racial bonuses |
| Racial bonuses | Standard, or Tasha's custom origin (move each bonus to any ability) |
| Ability cap | No score above 20 from ASIs or feats |
| ASI levels | Class levels 4, 8, 12, 16, 19, plus Fighter 6 and 14, Rogue 10. Each is +2 / +1+1 or a feat |
| Feat prerequisites | Tested from the entry's structured prerequisites |
| Multiclassing | Ability prerequisites for both the class left and the class entered; only the multiclass proficiencies are gained |
| Subclass level | Chosen at the class's subclass level, once |
| Spells | Only from the class (or subclass) list, only levels the character can cast; known and prepared counts per class |
| Spell slots | Single class: class table. Multiclass: combined caster level table, Warlock pact slots kept separate |

**Calculated:** ability modifiers, proficiency bonus, saving throws, skill bonuses (with expertise), passive Perception, Insight and Investigation, initiative bonus, spell save DC and spell attack per casting class, spell slots, hit point maximum (fixed average or rolled per level, recorded).

**Typed in, not calculated:** AC (the sheet shows the armor formula as a hint), and any item or feature effect with no structured numeric field.

## Approval and the D&D Beyond checklist

Every build change is one bundled request that the DM approves or returns; the sheet always shows the last approved build.

```mermaid
flowchart LR
    A[Player drafts] --> B{Rules pass?}
    B -- "no: fix flagged items" --> A
    B -- yes --> C[Awaiting DM]
    C --> D{DM approves?}
    D -- no --> E[Returned with note]
    E --> A
    D -- yes --> F[Sheet updated]
    F -- checklist --> G[Update D&D Beyond]
```

- **What needs approval:** level 1 creation, each level-up, and fixes to anything that changes the build. Notes, backstory and equipment save directly.
- **Bundle:** the full set of changes for one step (for a level-up: class taken, HP, subclass, ASI or feat, new spells and other choices), shown to the DM as a before/after diff.
- **States:** draft, submitted, approved, returned. One open request per character at a time.
- **Returned:** the DM's note is shown on the draft; the player edits and resubmits.
- **Suggested entries:** a player can attach a new content entry (wikidot link plus fields) to a request; the DM approves the entry first, then the request.

On approval the app writes a checklist for that character, for example: *Set Wizard to level 5. Add Fireball, Counterspell. Take Crusher: create it as campaign homebrew first (not yet flagged as homebrew).* The DM ticks items off; ticking a create-homebrew item sets the entry's homebrew flag, so the next character who takes it gets no create step.

## Users and access

Only people the DM has invited can create an account, and every page needs sign-in.

| Role | Can do |
| --- | --- |
| DM (admin) | Everything: invite and remove players, manage the content library, approve or return requests and entries, edit any character, tick checklists |
| Player | Create characters (as a level 1 request), draft and submit changes to own characters, edit own notes and equipment, suggest entries, view the party's approved sheets |

- **Invites:** the DM creates a one-time invite link from the admin page. The player opens it, picks a name, email and password, and the link stops working. Unused links expire after 7 days and can be revoked.
- **Login:** email and password, hashed with scrypt. Repeated wrong passwords pause sign-in for 15 minutes.
- **Forgotten passwords:** the DM creates a one-time reset link that lasts 24 hours. No email service is needed.
- **Sessions:** HTTP-only, Secure, SameSite=Lax cookie; server-side session table; 30-day expiry.
- **Bootstrap:** the DM account is created from the command line with `npm run create-dm`.

## Tech, data and hosting

One SvelteKit app over one SQLite file, packaged with Docker Compose so it moves from the VPS to the Pi by copying the database.

- **App:** SvelteKit (TypeScript), adapter-node. The rules checker and calculator are a pure TypeScript module in `src/lib/rules`, used by pages for instant feedback and by the server as the final check before saving.
- **Data:** SQLite through Drizzle ORM, WAL mode. Every row carries `campaign_id` so a second campaign is a small change later.

| Table | Holds |
| --- | --- |
| campaigns | Name, ruleset (2014), house-rule switches (multiclassing, feats, custom origin) |
| users | Email, password hash, display name, role |
| invites | Token, created by, used by, expiry |
| password_resets | Token, user, expiry |
| sessions | Session ID, user, expiry |
| entries | Content library: type, name, source, structured fields as JSON, summary, wikidot URL, SRD flag, homebrew-in-D&D-Beyond flag, status (approved, suggested or declined), DM note |
| characters | Owner, name, approved build snapshot as JSON, notes, equipment |
| change_requests | Character, kind (creation, level-up, fix), proposed build JSON, state, DM note, timestamps |
| checklist_items | Character, request, text, linked entry, done |

- **Build as JSON:** the approved build and each proposal are stored as one versioned JSON document. The rules module reads it, so a change in the rules never needs a table migration.
- **Hosting now:** a small x86 VPS. Compose runs the app and Caddy (automatic HTTPS). The database lives in a mounted volume.
- **Hosting later:** the same Compose file on the Raspberry Pi (ARM64 image) behind Cloudflare Tunnel; Caddy is swapped for the tunnel.
- **Backups:** nightly `sqlite3 .backup` to a dated file, keep 14, copied off the machine.
- **Secrets:** the session secret and the tunnel token in an `.env` file, never in the repo.

## Build plan

Each slice ends in something usable; slice 1 is a read-only party view built on the real rules module.

1. **Foundation:** project, Drizzle schema, SRD seed script, rules module with tests, read-only character sheet, Docker Compose.
2. **Login:** email and password, invites, sessions, roles.
3. **Content library:** browse and search entries, DM add and edit form, player suggestions.
4. **Character builder:** level 1 creation with live checking, submitted as the first request.
5. **Approvals:** DM queue with before/after diff, approve or return, D&D Beyond checklist.
6. **Level-up:** level-up builder for single and multiclass characters.
7. **Deploy:** VPS with Caddy and nightly backups.

**Later:** the initiative tracker as a page in the app, loading the party's names, AC and HP; the move to the Pi behind Cloudflare Tunnel; a second campaign.
