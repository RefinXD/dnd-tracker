// Saving by itself while someone works on a page: a moment after the last change, one save at a time, and again when it
// didn't work. Knows nothing about the page or the server. Tested in ./autosave.test.ts.

export type Answer =
	| { ok: true; version: string }
	| { ok: false; message: string; again?: boolean }; // again: trying later can help. Otherwise it stops for good

export type SaveState = { kind: 'saving' } | { kind: 'saved'; at: Date } | { kind: 'failed' | 'stopped'; message: string };

interface Options<Work> {
	version: string; // what the page started from
	send: (work: Work, version: string) => Promise<Answer>; // throws without a connection
	show: (state: SaveState) => void;
}

const AFTER = 1_000;
const AGAIN = 10_000;
const LOST = 'Not saved. Trying again…';

export class AutoSave<Work> {
	version: string;
	#options: Options<Work>;
	#next: { work: Work } | null = null; // what isn't saved yet
	#unsure: { work: Work } | null = null; // sent, but the answer never came, so the server may have it
	#timer: ReturnType<typeof setTimeout> | undefined;
	#running: Promise<boolean> | null = null;
	#stopped = false;

	constructor(options: Options<Work>) {
		this.#options = options;
		this.version = options.version;
	}

	get unsaved(): boolean {
		return !!(this.#next || this.#running);
	}

	change(work: Work) {
		this.#next = { work };
		if (!this.#stopped) this.#in(AFTER);
	}

	/** Tries again at once, such as when the connection is back. */
	retry() {
		if (this.#next) void this.flush();
	}

	/** Saves what isn't saved yet, now. Says whether everything is saved. */
	async flush(): Promise<boolean> {
		clearTimeout(this.#timer);
		if (this.#stopped) return false;
		this.#running ??= this.#save().finally(() => (this.#running = null));
		return this.#running;
	}

	/** Gives up what isn't saved, such as before discarding everything. Waits for the save that is under way. */
	async stop() {
		clearTimeout(this.#timer);
		this.#stopped = true;
		this.#next = null;
		await this.#running;
	}

	#in(ms: number) {
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => void this.flush(), ms);
	}

	async #save(): Promise<boolean> {
		const { send, show } = this.#options;
		while (this.#next) {
			// The server takes the same work twice. Anything newer on top of an old version looks like another tab.
			const now = this.#unsure ?? this.#next;
			show({ kind: 'saving' });
			const answer = await send(now.work, this.version).catch(() => null);
			this.#unsure = answer ? null : now;
			if (answer?.ok) {
				this.version = answer.version;
				if (this.#next === now) this.#next = null;
				continue;
			}
			if (answer && !answer.again) {
				this.#stopped = true;
				show({ kind: 'stopped', message: answer.message });
				return false;
			}
			show({ kind: 'failed', message: answer?.message ?? LOST });
			this.#in(AGAIN);
			return false;
		}
		clearTimeout(this.#timer);
		show({ kind: 'saved', at: new Date() });
		return true;
	}
}
