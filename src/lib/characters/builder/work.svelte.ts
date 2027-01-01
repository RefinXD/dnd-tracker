// What someone is changing about a character: the build as it is now, what that means, and one step back.
import { buildChanges } from '#lib/builder/changes.ts';
import { choicesFor, type Field } from '#lib/builder/choices.ts';
import { addLevel, removeClass, setField, type Edited, type Removed } from '#lib/builder/edits.ts';
import type { Content } from '#lib/builder/options.ts';
import { CLASSES, totalLevel, wear } from '#lib/rules/index.ts';
import type { Build, Issue, Item } from '#lib/rules/types.ts';

/** Something to look at before sending: a choice nobody made, or a broken rule. */
export interface Point {
	field?: string; // where it is on the page
	label: string;
	message: string;
	issue?: Issue;
}

export class Work {
	readonly base: Build;
	readonly content: Content;
	#items: Item[] | null;
	#changed: () => void;

	now = $state.raw<Build>() as Build;
	/** What the last change took out, or did besides. */
	removed = $state.raw<Removed[]>([]);
	note = $state('');
	#before = $state.raw<Build | null>(null);

	view = $derived.by(() => choicesFor(this.base, this.now, this.content));
	changes = $derived.by(() => buildChanges(this.#worn(this.base), this.#worn(this.now), this.content.lookup));
	/** The choices still to make, and the broken rules, in the order of the page. */
	points = $derived.by((): { open: Point[]; broken: Point[] } => {
		const fields = this.view.sections.flatMap((s) => s.fields);
		const all = [...fields.flatMap((f) => f.issues.map((issue) => ({ field: f.name, label: f.label, message: issue.message, issue }))), ...this.view.other.map((issue) => ({ label: '', message: issue.message, issue }))].filter((p) => !p.issue.allowed);
		const empty = fields.filter((f) => emptyRoll(f)).map((f) => ({ field: f.name, label: f.label, message: `${f.label}: not filled in.` }));
		return { open: [...all.filter((p) => p.issue.missing), ...empty], broken: all.filter((p) => !p.issue.missing && p.issue.severity !== 'warning') };
	});
	level = $derived.by(() => totalLevel(this.now));

	constructor({ base, now, content, items, changed }: { base: Build; now: Build; content: Content; items: Item[] | null; changed: () => void }) {
		this.base = base;
		this.content = content;
		this.#items = items;
		this.#changed = changed;
		this.now = now;
	}

	get canUndo() {
		return !!this.#before;
	}

	set(name: string, values: string[]) {
		this.#take(setField(this.now, name, values, this.content, this.base));
	}
	/** The level of a level-up goes to this class. Starts again from the base, since other choices belong to another class. */
	levelIn(classId: string) {
		const fresh = addLevel(this.base, classId);
		const lost = buildChanges(this.now, fresh, this.content.lookup).choices.some((c) => c.label !== 'Classes') && this.level > totalLevel(this.base);
		this.#take({ build: fresh, removed: lost ? [{ what: 'What you chose for the other class', why: `the level is now in ${CLASSES[classId].name}` }] : [] });
	}
	addClass(classId: string) {
		this.#take({ build: addLevel(this.now, classId), removed: [] });
	}
	removeClass(classId: string) {
		this.#take(removeClass(this.now, classId, this.content));
	}
	undo() {
		if (!this.#before) return;
		this.now = this.#before;
		this.#before = null;
		this.removed = [];
		this.#changed();
	}

	#take({ build, removed }: Edited) {
		if (build === this.now) return;
		this.#before = this.now;
		this.now = build;
		this.removed = removed;
		this.#changed();
	}
	#worn(b: Build) {
		return wear(b, this.#items, this.content.lookup);
	}
}

/** A new hit point roll nobody entered yet. The checker says nothing about it, since it counts as the average. */
export const emptyRoll = (f: Field) => f.kind === 'number' && f.fresh && f.value === null;
export const fieldId = (name: string) => `field-${name}`;
