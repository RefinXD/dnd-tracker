// What a character has spent, kept the same for everyone who looks at the sheet. A tap shows right away and is then saved.
// If that fails, it goes back to how it was.
import { invalidateAll } from '$app/navigation';
import { step, type Play, type Step } from '#lib/rules/play.ts';
import type { PlayNow, ShownPlay } from '#lib/server/party/play.ts';

const EVERY = 10_000;
const PATIENCE = 15_000;
const SHOWN = 8_000; // how long a message stays
const ENDED = 'Your session has ended. Sign in again.';

type Answer = { ok: true; now: PlayNow & { message?: string } } | { ok: false; message: string; ended?: boolean };

export class LivePlay {
	#data: () => ShownPlay;
	#address: string;
	#saving = false;
	#asked = 0; // counts steps, so that an answer from before a tap doesn't undo it on screen

	/** As the server last gave it. Loading the page's data again replaces it. */
	#saved: PlayNow = $derived.by(() => this.#data());
	#waiting = $state.raw<Step[]>([]);

	/** With the taps that are still being saved. A counter of their own gets its id on the server, so it shows a moment later. */
	play: Play = $derived.by(() =>
		this.#waiting.reduce((p, s) => {
			const did = s.kind === 'track' ? undefined : step(p, s, this.limits);
			return did?.ok ? did.play : p;
		}, this.#saved.play)
	);
	message = $state('');
	problem = $state('');
	#clear?: ReturnType<typeof setTimeout>;
	ended = $state(false);

	constructor(data: () => ShownPlay, address: string) {
		this.#data = data;
		this.#address = address;
	}

	get limits() { return this.#data().limits; }
	get canEdit() { return this.#data().canEdit; }
	get save() { return this.#data().save; }
	spent = (what: string) => this.play.spent[what] ?? 0;

	/** Takes a step: shows it, and saves it after the ones before it. Says whether it was saved. */
	async take(s: Step): Promise<boolean> {
		this.#say({});
		if (s.kind !== 'track') {
			const did = step(this.play, s, this.limits);
			if (!did.ok) {
				this.#say({ problem: did.message });
				return false;
			}
		}
		this.#asked++;
		this.#waiting = [...this.#waiting, s];
		if (this.#saving) return true;

		this.#saving = true;
		try {
			while (this.#waiting.length) {
				const next = this.#waiting[0];
				const answer = await this.#ask({ step: next, ...((next.kind === 'rest' || next.kind === 'undo') && { seen: this.#saved.stamp }) });
				if (!answer.ok) {
					this.#waiting = [];
					this.#say({ problem: answer.message });
					this.#asked++;
					if (!answer.ended) void this.refresh();
					return false;
				}
				this.#take(answer.now);
				this.#waiting = this.#waiting.slice(1);
				if (answer.now.message) this.#say({ message: answer.now.message });
			}
			return true;
		} finally {
			this.#saving = false;
		}
	}

	/** Asks what others changed. */
	async refresh() {
		const before = this.#asked;
		if (this.#waiting.length || this.ended) return;
		const answer = await this.#ask();
		if (before !== this.#asked) return;
		if (answer.ok) this.#take(answer.now);
		else if (answer.ended) this.#say({ problem: answer.message });
	}

	#say({ message = '', problem = '' }) {
		clearTimeout(this.#clear);
		this.message = message;
		this.problem = problem;
		if ((message || problem) && !this.ended) this.#clear = setTimeout(() => this.#say({}), SHOWN);
	}

	#take({ play, stamp, sheet }: PlayNow) {
		const other = sheet !== this.#saved.sheet;
		this.#saved = { play, stamp, sheet };
		if (other) void invalidateAll(); // the build or the equipment changed, so the numbers on the page did too
	}

	async #ask(body?: { step: Step; seen?: string }): Promise<Answer> {
		const failed = body ? 'Not saved. Try again.' : '';
		try {
			const res = await fetch(this.#address, {
				redirect: 'manual', // to the sign-in page
				signal: AbortSignal.timeout(PATIENCE),
				...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
			});
			if (res.type === 'opaqueredirect' || res.status === 401) {
				this.ended = true;
				return { ok: false, message: ENDED, ended: true };
			}
			const answer = await res.json();
			return res.ok ? { ok: true, now: answer } : { ok: false, message: res.status < 500 ? answer.message : failed };
		} catch {
			return { ok: false, message: failed };
		}
	}

	/** Keeps asking while the page is on screen, and at once when someone comes back to it. Returns how to stop. */
	watch() {
		const look = () => {
			if (!document.hidden) void this.refresh();
		};
		const timer = setInterval(look, EVERY);
		document.addEventListener('visibilitychange', look);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', look);
		};
	}
}
