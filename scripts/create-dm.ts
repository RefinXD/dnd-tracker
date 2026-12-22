// Creates the DM's account, or resets its password. Run on the machine that holds the database:
//   npm run create-dm -- --email you@example.com --name "Your name"
//   docker compose exec app npx tsx scripts/create-dm.ts --email you@example.com --name "Your name"
// The password is asked for twice and never shown. Running it again for the same email sets a new password.
import { createInterface } from 'node:readline';
import { CAMPAIGN_ID } from '../src/lib/server/content.ts';
import { cleanName, normalizeEmail, passwordProblem } from '../src/lib/server/auth/core.ts';
import { upsertDm } from '../src/lib/server/auth/store.ts';

function arg(name: string): string | undefined {
	const i = process.argv.indexOf(`--${name}`);
	return i > -1 ? process.argv[i + 1] : undefined;
}

function askHidden(question: string): Promise<string> {
	return new Promise((resolve) => {
		const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
		const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WritableStream };
		out._writeToOutput = (s: string) => {
			if (s.includes(question)) out.output.write(s);
			else if (s.includes('\n') || s.includes('\r')) out.output.write('\n');
		};
		rl.question(question, (answer) => {
			rl.close();
			resolve(answer);
		});
	});
}

async function main() {
	const email = normalizeEmail(arg('email'));
	const name = cleanName(arg('name') ?? 'DM');
	if (!email || !name) {
		console.error('Usage: npm run create-dm -- --email you@example.com --name "Your name"');
		process.exit(1);
	}
	const password = await askHidden('Password for the DM account: ');
	const confirm = await askHidden('Same password again: ');
	const problem = passwordProblem(password, confirm);
	if (problem) {
		console.error(problem);
		process.exit(1);
	}
	const result = await upsertDm({ email, password, name, campaignId: CAMPAIGN_ID });
	console.log(result === 'created' ? `DM account created for ${email}. Sign in at /login.` : `Password reset for ${email}; it is the DM account and was signed out everywhere.`);
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
