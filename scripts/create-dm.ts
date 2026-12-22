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

/** Asks each question in turn on one readline interface, without echoing what's typed. */
function askHidden(questions: string[]): Promise<string[]> {
	const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY ?? false });
	const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WritableStream };
	let prompt = '';
	out._writeToOutput = (s: string) => {
		if (s.includes(prompt)) out.output.write(prompt);
		else if (s.includes('\n') || s.includes('\r')) out.output.write('\n');
	};
	const answers: string[] = [];
	return new Promise((resolve, reject) => {
		const next = () => {
			if (answers.length === questions.length) {
				rl.close();
				return resolve(answers);
			}
			prompt = questions[answers.length];
			rl.question(prompt, (answer) => {
				answers.push(answer);
				next();
			});
		};
		rl.on('close', () => {
			if (answers.length < questions.length) reject(new Error('Input ended before both passwords were entered.'));
		});
		next();
	});
}

async function main() {
	const email = normalizeEmail(arg('email'));
	const name = cleanName(arg('name') ?? 'DM');
	if (!email || !name) {
		console.error('Usage: npm run create-dm -- --email you@example.com --name "Your name"');
		process.exit(1);
	}
	const [password, confirm] = await askHidden(['Password for the DM account: ', 'Same password again: ']);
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
