import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text, uniqueIndex, index } from 'drizzle-orm/sqlite-core';
import type { SheetNumbers } from '../../builder/changes.ts';
import type { Hideable } from '../../onboarding.ts';
import type { Play } from '../../rules/play.ts';
import type { Build, Entry, Item } from '../../rules/types.ts';

const now = sql`(unixepoch())`;
const created = () => integer('created_at', { mode: 'timestamp' }).notNull().default(now);

export interface CampaignOptions {
	multiclassing: boolean;
}

/** The last change of armor class from the equipment list or the DM's other bonus, to show on the sheet. */
export interface AcChange {
	at: number; // milliseconds, as in Date.now()
	text: string;
}

/** What a character was imported from, kept to compare the sheet with. */
export interface Imported {
	key: string; // the character's key in the import file, so a second import finds the same draft
	from: string; // e.g. 'D&D Beyond'
	numbers: SheetNumbers; // on the other sheet
	toSettle: string[]; // open questions the rules checker can't see
	before?: Build; // the build when it was first sent to the player, to show what they changed
	playerNote?: string;
}

export const campaigns = sqliteTable('campaigns', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	// The column's own default predates the move to the 2024 rules, and changing it would rebuild the table: always set it.
	ruleset: text('ruleset', { enum: ['2014', '2024'] }).notNull().default('2014'),
	options: text('options', { mode: 'json' }).$type<CampaignOptions>().notNull(),
	createdAt: created()
});

export const users = sqliteTable(
	'users',
	{
		id: text('id').primaryKey(),
		campaignId: text('campaign_id').notNull().references(() => campaigns.id),
		username: text('username').notNull(), // the name in the form it's looked up by, see usernameOf in src/lib/server/auth/core.ts
		passwordHash: text('password_hash').notNull(), // scrypt, see src/lib/server/auth/core.ts
		name: text('name').notNull(), // the username as they typed it
		role: text('role', { enum: ['dm', 'player'] }).notNull().default('player'),
		hidden: text('hidden', { mode: 'json' }).$type<Hideable[]>(), // help they have hidden
		createdAt: created()
	},
	(t) => [uniqueIndex('users_username').on(t.username)]
);

export const invites = sqliteTable('invites', {
	token: text('token').primaryKey(), // HMAC of the link's token (see src/lib/server/auth), never the token itself
	campaignId: text('campaign_id').notNull().references(() => campaigns.id),
	createdBy: text('created_by').notNull().references(() => users.id),
	usedBy: text('used_by').references(() => users.id),
	characterId: text('character_id').references(() => characters.id, { onDelete: 'set null' }), // given to whoever joins with it
	expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
	createdAt: created()
});

/** One-time links the DM makes for a player who forgot their password. */
export const passwordResets = sqliteTable('password_resets', {
	token: text('token').primaryKey(), // HMAC of the link's token, never the token itself
	userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
	expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
	createdAt: created()
});

export const sessions = sqliteTable('sessions', {
	id: text('id').primaryKey(), // HMAC of the cookie value (see src/lib/server/auth), never the raw token
	userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
	expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull()
});

/** Structured fields the rules engine reads (everything in Entry except id, type and name). */
export type EntryData = Omit<Entry, 'id' | 'type' | 'name'> & {
	castingTime?: string;
	range?: string;
	components?: string;
	duration?: string;
	// Equipment and magic items: shown, not used by the rules engine
	category?: string;
	cost?: string;
	weight?: string;
	rarity?: string;
	attunement?: boolean;
	// The DM's own list for an item from the free rules. It takes the place of `actions`, also when it's empty
	ownActions?: Entry['actions'];
};

export const entries = sqliteTable(
	'entries',
	{
		id: text('id').primaryKey(),
		campaignId: text('campaign_id').notNull().references(() => campaigns.id),
		type: text('type').$type<Entry['type']>().notNull(),
		name: text('name').notNull(),
		source: text('source').notNull(), // 'SRD 5.2', "Player's Handbook", 'Homebrew', ...
		srd: integer('srd', { mode: 'boolean' }).notNull().default(false),
		data: text('data', { mode: 'json' }).$type<EntryData>().notNull(),
		summary: text('summary'), // one line in the DM's own words
		description: text('description'), // full text: SRD entries only
		wikidotUrl: text('wikidot_url'),
		inDdbHomebrew: integer('in_ddb_homebrew', { mode: 'boolean' }).notNull().default(false),
		status: text('status', { enum: ['approved', 'suggested', 'declined'] }).notNull().default('approved'),
		suggestedBy: text('suggested_by').references(() => users.id),
		dmNote: text('dm_note'), // why a suggestion was declined
		createdAt: created()
	},
	(t) => [index('entries_type').on(t.campaignId, t.type)]
);

export const characters = sqliteTable('characters', {
	id: text('id').primaryKey(),
	campaignId: text('campaign_id').notNull().references(() => campaigns.id),
	ownerId: text('owner_id').references(() => users.id), // null until a player claims it
	name: text('name').notNull(),
	build: text('build', { mode: 'json' }).$type<Build>(), // last approved build; null before level 1 is approved
	notes: text('notes').notNull().default(''),
	equipment: text('equipment').notNull().default(''), // money and other notes; before `items` is read, everything
	items: text('items', { mode: 'json' }).$type<Item[]>(), // null until the text is read, see scripts/read-equipment.ts
	acChange: text('ac_change', { mode: 'json' }).$type<AcChange>(), // the latest
	play: text('play', { mode: 'json' }).$type<Play>(), // what is spent, conditions and concentration; null before the first step
	isSample: integer('is_sample', { mode: 'boolean' }).notNull().default(false),
	updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().default(now),
	createdAt: created()
});

export const changeRequests = sqliteTable('change_requests', {
	id: text('id').primaryKey(),
	characterId: text('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
	kind: text('kind', { enum: ['creation', 'level-up', 'fix', 'import', 'swap'] }).notNull(),
	base: text('base', { mode: 'json' }).$type<Build>(), // the approved build it started from; null when kind is 'import'
	proposed: text('proposed', { mode: 'json' }).$type<Build>().notNull(),
	state: text('state', { enum: ['draft', 'submitted', 'approved', 'returned'] }).notNull().default('draft'),
	imported: text('imported', { mode: 'json' }).$type<Imported>(), // set when kind is 'import'
	playerNote: text('player_note'), // for an import it's in `imported`
	dmNote: text('dm_note'),
	submittedAt: integer('submitted_at', { mode: 'timestamp' }),
	decidedAt: integer('decided_at', { mode: 'timestamp' }),
	createdAt: created()
});

export const checklistItems = sqliteTable('checklist_items', {
	id: text('id').primaryKey(),
	characterId: text('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
	requestId: text('request_id').notNull().references(() => changeRequests.id, { onDelete: 'cascade' }),
	text: text('text').notNull(),
	entryId: text('entry_id').references(() => entries.id), // set when ticking it should flag the entry as D&D Beyond homebrew
	done: integer('done', { mode: 'boolean' }).notNull().default(false),
	createdAt: created()
});
