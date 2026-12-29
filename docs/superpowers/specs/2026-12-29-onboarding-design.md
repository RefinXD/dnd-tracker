# Onboarding: design

2026-12-29. Approved by the DM. From feedback: players were lost after joining.

## Why

A new player signs up and sees "The DM hasn't added any characters yet", even when their draft is ready. The DM has to
notice that they joined and send the draft. Nothing says what happens next.

**Done means:** a player who opens an invite made for a character lands on a page that says what to do next, and gets to
an accepted character without asking anyone how the app works.

## What people see

- **Invites:** when making one, the DM can pick a character nobody plays. The invite page names it, and joining gives it
  to the player. If someone else got the character in the meantime, joining still works and they wait for another.
- **Checklist** on a player's home page: join, finish the character, send it to the DM, the DM accepts it. It follows the
  character's real state, also when the DM returns it. It's gone once a character is accepted, or when they hide it.
- **Without a character:** "You're in. The DM still has to give you a character."
- **The DM's home page** lists players without a character, with a picker to give them one.
- **Tips** above the form on a draft: a few lines, which can be hidden and shown again.

## Approaches

| Option | Trade-off |
| --- | --- |
| **A checklist from the character's state, and tips in place (picked)** | Always true, works without JavaScript. Needs a place on the page |
| Pop-up tour | Points at things, but people click it away, and it breaks when a page changes |
| Help page | Least work, but someone who is lost has to find it first |

What is hidden is stored with the account, so it stays hidden on a phone too.

## Not in this piece

- A character from scratch: it comes after the character builder.
- Invites that already exist stay without a character. The DM can revoke them and make new ones.

## Pieces

| Piece | Where |
| --- | --- |
| `invites.character_id`, `users.hidden` | One migration. Run `npm run db:migrate` when updating |
| `checklist(characters)`: steps from the state, no database | `src/lib/onboarding.ts`, tested beside it |
| `unclaimed`, `giveCharacter`, `playersWithout` | `src/lib/server/party/store.ts` |
| Checklist, DM's list, tips | `routes/+page.svelte`, `lib/characters/DraftTips.svelte` |

## Review focus

1. Two open invites can't be for the same character.
2. The character was given away, or its invite revoked, before the player joined.
3. Hiding the tips must not lose unsaved answers in the form below.
4. A player can't give themselves a character or see the names of others' drafts.
5. A removed player's character can be offered again.
