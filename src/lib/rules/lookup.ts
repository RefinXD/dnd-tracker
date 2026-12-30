// Finding library entries: by id, or by name for the choices a build stores by name.
import type { Entry, Lookup } from './types.ts';

/** The key an option is found under. Weapons are in the group 'weapon-mastery'. */
export const optionKey = (group: string, name: string) => `option:${group}:${name.toLowerCase()}`;

/** Without the detail a stored name can end with: 'Agonizing Blast (Eldritch Blast)' -> 'Agonizing Blast'. */
const withoutDetail = (key: string) => key.replace(/ \([^()]*\)$/, '');

/** That detail in lower case: 'eldritch blast'. */
export const detailOf = (name: string) => / \(([^()]*)\)$/.exec(name)?.[1].toLowerCase();

/** Finds entries by id, and class options and weapons by `optionKey`. */
export function makeLookup(entries: Entry[]): Lookup {
	const found = new Map<string, Entry>();
	for (const e of entries) {
		found.set(e.id, e);
		if (e.type === 'class-option' && e.group) found.set(optionKey(e.group, e.name), e);
		if (e.weapon && e.type === 'equipment') found.set(optionKey('weapon-mastery', e.name), e);
	}
	return (id) => found.get(id) ?? (id.startsWith('option:') ? found.get(withoutDetail(id)) : undefined);
}
