// Applies the SQL migrations in ./drizzle (created by `npm run db:generate`).
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { usernameOf } from '../src/lib/server/auth/core.ts';
import { db } from '../src/lib/server/db/index.ts';

const sqlite = db.$client;
const has = (table: string) => !!sqlite.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(table);

/** The move to the 2024 rules rewrites the content library, so a 2014 database is copied first. */
function before2024() {
	if (!has('campaigns') || !sqlite.prepare("select 1 from campaigns where ruleset = '2014'").get()) return;
	const old = sqlite
		.prepare(
			`select name from characters where is_sample = 0 and (json_extract(build, '$.version') = 1
			 or exists (select 1 from change_requests r where r.character_id = characters.id and json_extract(r.proposed, '$.version') = 1))`
		)
		.all() as { name: string }[];
	if (old.length) throw new Error(`These characters were made with the 2014 rules and can't be converted: ${old.map((c) => c.name).join(', ')}. Nothing was changed.`);
	const dir = dirname(sqlite.name);
	let copy = join(dir, 'ledger-before-2024.db');
	for (let n = 2; existsSync(copy); n++) copy = join(dir, `ledger-before-2024-${n}.db`);
	sqlite.prepare('vacuum into ?').run(copy);
	console.log(`Copied the database to ${copy} first.`);
}

/** Accounts used to have an email. Its place is taken by a username made from their name, and nothing of it is left in the file. */
function afterEmails() {
	const set = sqlite.prepare('update users set username = ? where id = ?');
	const users = sqlite.prepare('select id, name, username from users').all() as { id: string; name: string; username: string }[];
	for (const u of users) set.run(usernameOf(u.name) ?? u.username, u.id); // SQL's lower() only knows plain letters
	try {
		sqlite.exec('vacuum');
		sqlite.pragma('wal_checkpoint(truncate)');
	} catch {
		console.log('The accounts are updated, but traces of the emails may stay in the file until it is compacted: something else is using the database.');
	}
	if (users.length) console.log(`Emails removed. Accounts now sign in with a username: ${users.map((u) => u.name).join(', ')}.`);
}

try {
	before2024();
	const hadEmails = has('users') && !!sqlite.prepare("select 1 from pragma_table_info('users') where name = 'email'").get();
	migrate(db, { migrationsFolder: './drizzle' });
	if (hadEmails) afterEmails();
	console.log('Migrations applied.');
	if (has('entries') && sqlite.prepare("select 1 from entries where srd = 1 and source = 'SRD 5.1'").get()) console.log('The library still holds the 2014 rules. Run npm run seed:no-sample next.');
} catch (e) {
	console.error(e instanceof Error ? e.message : e);
	process.exit(1);
}
