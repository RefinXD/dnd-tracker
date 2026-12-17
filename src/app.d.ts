// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		// Filled in by the auth hook in slice 2.
		interface Locals {
			user?: { id: string; name: string; role: 'dm' | 'player' };
		}
	}
}

export {};
