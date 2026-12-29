# Spell traits and side window: design

2026-12-29. Approved by the DM. From player feedback.

## Why

A wizard filling in a draft picks from 71 level 1 and 2 spells, by name only. Players want to narrow the list by what a
spell does, and to read a spell without opening a tab or losing their place.

## What people see

- **Traits (DM).** Damage, Healing, Support, Control, Utility, Summoning. A spell can have several.
- **Damage types (DM).** A spell with the trait Damage also has its damage types, such as Fire.
- **Spell lists on a draft:** a search box and a button per trait. Two traits show spells with either one. With Damage
  on, a damage type can be chosen too, and it narrows only the Damage part. Picked spells always stay in the list.
- **Side window:** a click on a spell's name opens it beside the list, and the next click replaces it. Only the tick box
  picks a spell. On a phone it comes up from the bottom. Escape, the close button and the Back button close it.
- **Character sheet:** spell names open the same side window.
- **Library:** filters for trait and damage type. Spells in the list open the side window; other entries open their
  page. The form for a spell has both.
- **Spells from outside the SRD:** the side window shows the DM's summary, the facts and the wikidot link. The app has no
  rules text for them, and wikidot doesn't allow its pages inside another site.

## How a spell gets its traits

A spell has a trait only if that is a reason to pick it. Side effects don't count: Ray of Frost is Damage, not Control.

| Trait | Means |
| --- | --- |
| Damage | Deals damage, or adds damage to attacks |
| Healing | Restores hit points, ends conditions, or brings back the dead |
| Support | Helps or protects you or your allies |
| Control | Hinders enemies, or shapes the battlefield |
| Utility | Travel, information, light, objects, disguise, talking |
| Summoning | Brings a creature that fights for you or serves you. Its attacks don't make it Damage |

Damage types list every type the caster can choose. A type that is only the weapon's own isn't listed.

## Approaches

| Option | Trade-off |
| --- | --- |
| **Tags written by hand, kept in the project (picked)** | 394 spells to read once. Right for spells no pattern finds |
| Work them out from the text | No upkeep, but the open data marks damage on 89 spells and nothing else, and 55 spells have no text |
| Use the school of magic | Already there, but Cure Wounds and Shield are both Abjuration |

## Not in this piece

- Traits on SRD spells can't be edited in the app: a reseed resets SRD entries, as it does now.
- Feats keep their link to wikidot.
