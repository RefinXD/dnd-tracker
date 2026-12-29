// Runs the built app and Tailscale Funnel together. The funnel opens once the app is listening, and when either one
// stops, so does the other: the public address never outlives the app.
//
//   npm run share
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import type { Server } from 'node:http';

const entry = new URL('../build/index.js', import.meta.url);

async function main() {
	if (!existsSync(entry)) throw new Error('There is no build yet. Run `npm run build` first.');

	// Importing the build starts the server. It closes itself on Ctrl+C (SIGINT) and SIGTERM.
	const { server, port } = (await import(entry.href)) as { server: Server; port: string };
	if (!server.listening) await once(server, 'listening'); // throws if the port is taken, so no funnel to another app

	// Without --bg, the funnel lasts only as long as this process.
	const funnel = spawn('tailscale', ['funnel', port], { stdio: 'inherit' });

	let stopping = false;
	const stop = () => {
		stopping = true;
		funnel.kill();
	};
	process.on('SIGINT', stop);
	process.on('SIGTERM', stop);
	process.on('exit', stop);

	const funnelStopped = (why: string) => {
		if (stopping) return;
		console.error(`${why} Stopping the app too.`);
		process.exitCode = 1;
		process.emit('SIGTERM');
	};
	funnel.on('error', (e) => funnelStopped(`Couldn't start Tailscale (is it installed?): ${e.message}.`));
	funnel.on('exit', () => funnelStopped('The funnel stopped.'));
}

main().catch((e) => {
	console.error(e instanceof Error ? e.message : e);
	process.exit(1);
});
