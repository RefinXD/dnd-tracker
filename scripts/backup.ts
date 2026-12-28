// Copies the database to ./backups, for running the app without Docker (Docker has its own: scripts/backup.sh).
// Safe while the app is running. Each copy is checked before it's kept. One per day, and the newest 14 stay.
//
//   npm run backup
import { appendFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';

const KEEP = 14;
const source = process.env.DATABASE_PATH ?? './data/ledger.db';
const folder = process.env.BACKUP_DIR ?? './backups';
const OURS = /^ledger-\d{4}-\d{2}-\d{2}\.db$/; // only these are ever deleted

const pad = (n: number) => String(n).padStart(2, '0');
const now = new Date();
const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

/** To the screen, and to a log, since a scheduled run has no screen. */
function say(message: string) {
	console.log(message);
	if (existsSync(folder)) appendFileSync(join(folder, 'backup.log'), `${day} ${pad(now.getHours())}:${pad(now.getMinutes())}  ${message}\n`);
}

async function main() {
	mkdirSync(folder, { recursive: true });
	const name = `ledger-${day}.db`;
	const partial = join(folder, `${name}.partial`);
	rmSync(partial, { force: true });

	const live = new Database(source, { readonly: true, fileMustExist: true });
	try {
		await live.backup(partial);
	} finally {
		live.close();
	}

	const copy = new Database(partial);
	try {
		copy.pragma('journal_mode = DELETE'); // so the copy is one file, with nothing beside it
		const result = copy.pragma('integrity_check', { simple: true });
		if (result !== 'ok') throw new Error(`The copy is damaged: ${result}`);
		const count = (table: string) => (copy.prepare(`select count(*) n from ${table}`).get() as { n: number }).n;
		say(`${name}: ${count('characters')} characters, ${count('entries')} library entries, ${count('users')} accounts.`);
	} finally {
		copy.close();
	}
	renameSync(partial, join(folder, name));

	const old = readdirSync(folder).filter((f) => OURS.test(f)).sort().reverse().slice(KEEP);
	for (const f of old) rmSync(join(folder, f));
	if (old.length) say(`Removed ${old.length} older than the newest ${KEEP}.`);
}

main().catch((e) => {
	say(`FAILED, older backups were kept: ${e instanceof Error ? e.message : e}`);
	process.exit(1);
});
