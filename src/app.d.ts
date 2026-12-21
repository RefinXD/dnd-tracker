// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		// Set by the auth hook in src/hooks.server.ts from the session cookie.
		interface Locals {
			user?: { id: string; name: string; role: 'dm' | 'player'; campaignId: string };
		}
	}
}

export {};
