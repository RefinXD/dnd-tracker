// Turns the equipment text of every character into a list, once, after db:migrate and the seed. Changes nothing at all if
// anyone's armor class would come out different. Characters that have a list already are left alone, so it's safe to re-run.
//
//   npm run read-equipment
import { db } from '../src/lib/server/db/index.ts';
import { CAMPAIGN_ID, loadContent } from '../src/lib/server/content.ts';
import { readAllEquipment } from '../src/lib/server/party/equipment.ts';

const counted = (n: number) => `${n} character${n === 1 ? '' : 's'}`;

function main() {
	if (!db.$client.prepare("select 1 from pragma_table_info('characters') where name = 'items'").get()) throw new Error('Run npm run db:migrate and npm run seed:no-sample first. Nothing was changed.');
	if (!loadContent().catalog().some((e) => e.shield)) throw new Error("The library doesn't know yet what a shield is. Run npm run seed:no-sample first. Nothing was changed.");
	const result = readAllEquipment(CAMPAIGN_ID);
	if (!result.ok) throw new Error(`Armor class would change for ${counted(result.names.length)}. Nothing was changed.\n${result.names.join('\n')}`);
	console.log(result.read ? `${counted(result.read)} read. Armor class is the same for all.` : 'Nothing left to read.');
}

try {
	main();
} catch (e) {
	console.error(e instanceof Error ? e.message : e);
	process.exit(1);
}
