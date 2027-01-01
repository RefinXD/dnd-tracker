// The 15 conditions of the 2024 rules, in our own words. The notes stand next to what a condition affects. They never change
// a number on the sheet.
import type { Play } from './play.ts';

export interface Condition {
	name: string;
	text: string;
	attacks?: string;
	saves?: string;
	checks?: string;
	speed?: string;
	stops?: boolean; // no actions, so no concentration either
}

const FAIL = 'Strength and Dexterity saves fail';

export const CONDITIONS: Record<string, Condition> = {
	blinded: {
		name: 'Blinded', attacks: 'disadvantage on attack rolls', checks: 'checks that need sight fail',
		text: "You can't see, and fail any check that needs sight. Your attacks have disadvantage, and attacks against you have advantage."
	},
	charmed: { name: 'Charmed', text: "You can't attack whoever charmed you, or aim anything harmful at them. They have advantage on checks to deal with you socially." },
	deafened: { name: 'Deafened', checks: 'checks that need hearing fail', text: "You can't hear, and fail any check that needs hearing." },
	exhaustion: {
		name: 'Exhaustion',
		text: 'Each level takes 2 off every attack roll, check and saving throw, and 5 feet off your speed. At level 6 you die. A long rest takes off one level.'
	},
	frightened: {
		name: 'Frightened', attacks: 'disadvantage while you can see what you fear', checks: 'disadvantage while you can see what you fear',
		text: "While you can see what you fear, your attacks and checks have disadvantage. You can't choose to move closer to it."
	},
	grappled: {
		name: 'Grappled', attacks: 'disadvantage against anyone but the grappler', speed: 'speed 0',
		text: 'Your speed is 0, and your attacks against anyone but the grappler have disadvantage. The grappler can drag or carry you along.'
	},
	incapacitated: {
		name: 'Incapacitated', attacks: 'no actions, bonus actions or reactions', stops: true,
		text: "You can't take actions, bonus actions or reactions, and you can't speak. Your concentration ends. If you roll initiative now, you have disadvantage."
	},
	invisible: {
		name: 'Invisible', attacks: "advantage against anyone who can't see you",
		text: "Nobody can target you with something that needs sight. Against anyone who can't see you, your attacks have advantage and theirs have disadvantage. You have advantage on initiative."
	},
	paralyzed: {
		name: 'Paralyzed', attacks: 'no actions, bonus actions or reactions', saves: FAIL, speed: 'speed 0', stops: true,
		text: "You are incapacitated, your speed is 0, and your Strength and Dexterity saves fail. Attacks against you have advantage, and a hit from within 5 feet is a critical hit."
	},
	petrified: {
		name: 'Petrified', attacks: 'no actions, bonus actions or reactions', saves: FAIL, speed: 'speed 0', stops: true,
		text: 'You are turned to stone and incapacitated, and your speed is 0. Your Strength and Dexterity saves fail, and attacks against you have advantage. You resist all damage and can\'t be poisoned.'
	},
	poisoned: { name: 'Poisoned', attacks: 'disadvantage on attack rolls', checks: 'disadvantage on checks', text: 'Your attacks and checks have disadvantage.' },
	prone: {
		name: 'Prone', attacks: 'disadvantage on attack rolls', speed: 'crawl, or spend half your speed to stand up',
		text: 'You can only crawl, or spend half your speed to stand up. Your attacks have disadvantage. Attacks against you have advantage from within 5 feet, and disadvantage from further away.'
	},
	restrained: {
		name: 'Restrained', attacks: 'disadvantage on attack rolls', saves: 'disadvantage on Dexterity saves', speed: 'speed 0',
		text: 'Your speed is 0. Your attacks and Dexterity saves have disadvantage, and attacks against you have advantage.'
	},
	stunned: {
		name: 'Stunned', attacks: 'no actions, bonus actions or reactions', saves: FAIL, stops: true,
		text: 'You are incapacitated, and your Strength and Dexterity saves fail. Attacks against you have advantage.'
	},
	unconscious: {
		name: 'Unconscious', attacks: 'no actions, bonus actions or reactions', saves: FAIL, speed: 'speed 0', stops: true,
		text: "You are incapacitated and prone, drop what you hold, and don't notice what happens. Your speed is 0, and your Strength and Dexterity saves fail. Attacks against you have advantage, and a hit from within 5 feet is a critical hit."
	}
};

/** What the conditions do to one part of the sheet: "Poisoned: disadvantage on attack rolls". */
export function conditionNotes({ conditions, exhaustion }: Pick<Play, 'conditions' | 'exhaustion'>, part: 'attacks' | 'saves' | 'checks' | 'speed'): string[] {
	const notes = conditions.flatMap((id) => (CONDITIONS[id]?.[part] ? [`${CONDITIONS[id].name}: ${CONDITIONS[id][part]}`] : []));
	if (!exhaustion) return notes;
	const rolls = { attacks: 'attack rolls', saves: 'saving throws', checks: 'checks' };
	return [...notes, `Exhaustion ${exhaustion}: ${part === 'speed' ? `${exhaustion * 5} feet slower` : `−${exhaustion * 2} on ${rolls[part]}`}`];
}
