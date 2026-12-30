<script lang="ts">
	import { enhance } from '$app/forms';
	import { ABILITIES, ABILITY_NAMES, CLASSES, MAGIC_INITIATE, MAGIC_INITIATE_LISTS, PICK_GROUPS, SKILLS } from '#lib/rules/data.ts';
	import { ACTION_KINDS, ARMOR_KINDS, FEAT_KINDS, FIELDS, MASTERIES, OPTION_CLASS, RARITIES, SCHOOLS, SPELL_PICKS, WEAPON_KINDS, WEAPON_PROPERTIES, isItem, skillName, spellLevel, type EntryType, type FormValues } from './fields.ts';

	import ItemActions from './ItemActions.svelte';
	import { DAMAGE_TYPES, TRAITS } from './spells.ts';

	interface Pick {
		id: string;
		name: string;
		classes: string[];
		group?: keyof typeof OPTION_CLASS;
	}
	interface Props {
		type: EntryType;
		values: FormValues;
		problems?: string[];
		species: Pick[];
		originFeats: Pick[];
		subclasses: Pick[];
		classOptions: Pick[];
		sources: string[];
		dm: boolean;
		/** SRD entry: only the summary, link and homebrew tick can change, and what an item does. */
		locked?: boolean;
		/** A locked item whose actions the DM changed: they can go back to the original. */
		changed?: boolean;
		submit: string;
		cancel: string;
	}
	let { type, values, problems = [], species, originFeats, subclasses, classOptions, sources, dm, locked = false, changed = false, submit, cancel }: Props = $props();

	const groups = $derived(locked ? (isItem(type) ? (['itemActions'] as const) : []) : (FIELDS[type] ?? []));
	const v = (name: string) => values[name]?.[0] ?? '';
	const has = (name: string, value: string) => (values[name] ?? []).includes(value);
	const featOptions = $derived(originFeats.flatMap((f) => (f.id === MAGIC_INITIATE ? MAGIC_INITIATE_LISTS.map((l) => ({ id: `${f.id}:${l}`, name: `${f.name} (${CLASSES[l].name})` })) : [f])));
	const classNames = Object.entries(CLASSES).map(([id, c]) => ({ id, name: c.name }));
</script>

{#snippet text(name: string, label: string, hint = '', max = 200)}
	<label>{label}<input {name} value={v(name)} maxlength={max} placeholder={hint} /></label>
{/snippet}
{#snippet number(name: string, label: string, min: number, max: number)}
	<label class="num">{label}<input type="number" {name} value={v(name)} {min} {max} step="1" /></label>
{/snippet}
{#snippet tick(name: string, label: string, value = 'on')}
	<label class="tick"><input type="checkbox" {name} {value} checked={has(name, value)} />{label}</label>
{/snippet}
{#snippet select(name: string, label: string, options: { id: string; name: string }[], none = 'Choose…')}
	<label>{label}
		<select {name}>
			<option value="">{none}</option>
			{#each options as o (o.id)}<option value={o.id} selected={v(name) === o.id}>{o.name}</option>{/each}
		</select>
	</label>
{/snippet}
{#snippet scores(prefix: string, legend: string, min: number, max: number)}
	<fieldset>
		<legend>{legend}</legend>
		<div class="nums">{#each ABILITIES as a}{@render number(`${prefix}.${a}`, ABILITY_NAMES[a], min, max)}{/each}</div>
	</fieldset>
{/snippet}

<form method="POST" class="card" {@attach enhance(() => async ({ update }) => update({ reset: false }))}>
	{#if problems.length}
		<ul class="bad" role="alert">{#each problems as p}<li>{p}</li>{/each}</ul>
	{/if}

	{#if !locked}
		<div class="row">
			{@render text('name', 'Name', '', 100)}
			<label>Source<input name="source" value={v('source')} maxlength="100" list="sources" placeholder="Book title or Homebrew" /></label>
			<datalist id="sources">{#each sources as s}<option value={s}></option>{/each}</datalist>
		</div>
	{/if}
	{@render text('summary', 'Summary, one line in your own words', '', 300)}
	{@render text('wikidotUrl', 'Link to the full rules on wikidot', 'http://dnd2024.wikidot.com/…', 300)}

	{#each groups as g (g)}
		{#if g === 'spell'}
			<div class="row">
				{@render select('level', 'Level', Array.from({ length: 10 }, (_, i) => ({ id: String(i), name: spellLevel(i) })))}
				{@render select('school', 'School', SCHOOLS.map((s) => ({ id: s, name: s })))}
				{@render text('castingTime', 'Casting time', '1 action')}
				{@render text('range', 'Range', '60 feet')}
				{@render text('components', 'Components', 'V, S, M (a feather)', 300)}
				{@render text('duration', 'Duration', '1 minute')}
			</div>
			<div class="ticks">{@render tick('concentration', 'Concentration')}{@render tick('ritual', 'Ritual')}</div>
			<fieldset>
				<legend>What it's good for</legend>
				<div class="ticks">{#each Object.entries(TRAITS) as [id, name] (id)}{@render tick('traits', name, id)}{/each}</div>
				<p class="mut small">Tick only what someone would pick the spell for. Support includes protecting yourself. Control is anything that hinders enemies.</p>
			</fieldset>
			<fieldset>
				<legend>Damage types, if it deals damage</legend>
				<div class="ticks">{#each DAMAGE_TYPES as t (t)}{@render tick('damageTypes', t, t)}{/each}</div>
			</fieldset>
			<fieldset>
				<legend>Classes that can take it</legend>
				<div class="ticks">{#each classNames as c (c.id)}{@render tick('classes', c.name, c.id)}{/each}</div>
			</fieldset>
			<details open={!!values.subclassLists?.length}>
				<summary>Only through a subclass</summary>
				<div class="ticks">
					{#each subclasses as s (s.id)}{#each s.classes as c (c)}{@render tick('subclassLists', `${s.name} (${CLASSES[c]?.name ?? c})`, `${c}:${s.id}`)}{/each}{/each}
				</div>
			</details>
		{:else if g === 'class'}
			{@render select('class', 'Class', classNames)}
		{:else if g === 'featureLevel'}
			{@render number('level', 'Level gained', 1, 20)}
		{:else if g === 'parentSpecies'}
			{@render select('parent', 'Species', species)}
		{:else if g === 'parentSubclass'}
			{@render select('parent', 'Subclass', subclasses)}
		{:else if g === 'speed'}
			{@render number('speed', 'Walking speed in feet', 0, 120)}
		{:else if g === 'background'}
			<fieldset>
				<legend>Ability scores its bonuses can go to</legend>
				<div class="ticks">{#each ABILITIES as a}{@render tick('abilityOptions', ABILITY_NAMES[a], a)}{/each}</div>
				<p class="mut small">Tick three. For a background from an older book, tick none: its bonuses can go anywhere.</p>
			</fieldset>
			{@render select('originFeat', 'Origin feat', featOptions, 'The player picks one')}
		{:else if g === 'originFeats'}
			{@render number('originFeats', 'Origin feats the player picks', 0, 3)}
		{:else if g === 'featKind'}
			{@render select('featKind', 'Kind of feat', Object.entries(FEAT_KINDS).map(([id, name]) => ({ id, name })), 'Not set')}
			{@render tick('repeatable', 'Can be taken more than once')}
		{:else if g === 'skillChoice'}
			<details open={!!v('skillPicks')}>
				<summary>Skills the player picks</summary>
				{@render number('skillPicks', 'How many', 0, 6)}
				<fieldset>
					<legend>From these skills (tick none for any skill)</legend>
					<div class="ticks">{#each Object.keys(SKILLS) as s}{@render tick('skillFrom', skillName(s), s)}{/each}</div>
				</fieldset>
				{@render tick('skillOrTool', 'Tools can be taken instead')}
			</details>
		{:else if g === 'spells'}
			<label>Always prepared spells
				<textarea name="grantedSpells" rows="3" maxlength="2000" placeholder="3: Guidance, Guiding Bolt">{v('grantedSpells')}</textarea>
			</label>
			<p class="mut small">One line per {type === 'subclass' ? 'class' : 'character'} level. The spells must be in the library.</p>
		{:else if g === 'abilities'}
			{@render scores('ability', 'Fixed ability score increases', 0, 4)}
			<p class="mut small">Leave these blank if the player picks which score goes up.</p>
		{:else if g === 'feat-choices'}
			<fieldset>
				<legend>Scores the player can raise by 1</legend>
				<div class="ticks">{#each ABILITIES as a}{@render tick('raises', ABILITY_NAMES[a], a)}{/each}</div>
				<p class="mut small">Tick every score they can choose from. Tick none if it raises no score, or if it's an epic boon that can raise any.</p>
				{@render tick('saveFromRaise', 'Also gives proficiency in saving throws with that score, like Resilient')}
			</fieldset>
			<details open={['expertisePicks', 'skillOrExpertise', 'spellPicks', 'spellPickLevel', 'spellPickSchools', 'spellPickRitual', 'weaponMastery', 'asks'].some(v)}>
				<summary>Other choices the player makes</summary>
				{@render number('expertisePicks', 'Skills to get expertise in', 0, 6)}
				<fieldset>
					<legend>Proficiency in one of these skills, or expertise if they already have it</legend>
					<div class="ticks">{#each Object.keys(SKILLS) as s}{@render tick('skillOrExpertise', skillName(s), s)}{/each}</div>
				</fieldset>
				<fieldset>
					<legend>Spells the player picks, always prepared</legend>
					<div class="row">
						{@render select('spellPicks', 'How many', SPELL_PICKS.map((n) => ({ id: n, name: n === 'proficiency' ? 'As many as the proficiency bonus' : n })), 'None')}
						{@render select('spellPickLevel', 'Level', Array.from({ length: 9 }, (_, i) => ({ id: String(i + 1), name: spellLevel(i + 1) })))}
					</div>
					<div class="ticks">{#each SCHOOLS as s}{@render tick('spellPickSchools', s, s)}{/each}</div>
					<p class="mut small">Tick no school if any will do.</p>
					{@render tick('spellPickRitual', 'Rituals only')}
				</fieldset>
				{@render tick('weaponMastery', 'One more weapon mastery, like Weapon Master')}
				{@render text('asks', 'Something else the player fills in', 'Damage type', 60)}
			</details>
		{:else if g === 'option'}
			{@render select('group', 'Kind of option', Object.entries(OPTION_CLASS).map(([id, cls]) => ({ id, name: `${PICK_GROUPS[id][0]} (${CLASSES[cls].name})` })))}
			{@render number('level', 'Class level needed, if any', 1, 20)}
			{@render select('needs', 'Another option needed', classOptions.map((o) => ({ id: o.id, name: o.group ? `${o.name} (${PICK_GROUPS[o.group][0]})` : o.name })), 'None')}
			{@render text('reminder', 'Something the DM checks', 'needs a warlock cantrip that deals damage')}
			<p class="mut small">The DM sees this after the option's name, on every character that has it.</p>
			{@render tick('repeatable', 'Can be taken more than once')}
		{:else if g === 'prereq'}
			<details open={!!(v('minLevel') || v('proficiency') || v('spellcasting') || ABILITIES.some((a) => v(`prereq.${a}`)))}>
				<summary>Prerequisites</summary>
				{@render scores('prereq', 'Minimum ability scores', 1, 20)}
				<div class="ticks">
					<label class="tick"><input type="radio" name="prereqMode" value="all" checked={v('prereqMode') !== 'any'} />All of them</label>
					<label class="tick"><input type="radio" name="prereqMode" value="any" checked={v('prereqMode') === 'any'} />Any one of them</label>
				</div>
				<div class="row">
					{@render number('minLevel', 'Character level', 1, 20)}
					{@render text('proficiency', 'Proficiency (the DM confirms it)', 'heavy armor', 100)}
				</div>
				{@render tick('spellcasting', 'Can cast at least one spell')}
			</details>
		{:else if g === 'caster'}
			<fieldset>
				<legend>Spellcasting</legend>
				{@render tick('caster', 'Gives spellcasting at a third of the class level, like Eldritch Knight')}
				{@render select('castAbility', 'Spellcasting ability', ABILITIES.map((a) => ({ id: a, name: ABILITY_NAMES[a] })))}
				{@render tick('savant', "Adds free spells to a wizard's spellbook, like Evocation Savant")}
			</fieldset>
			{@render select('unarmoredAbility', 'Armor class without armor: 10 + Dexterity + …', ABILITIES.map((a) => ({ id: a, name: ABILITY_NAMES[a] })), 'No change')}
		{:else if g === 'item'}
			<div class="row">
				{@render text('category', 'Category', type === 'equipment' ? 'Martial Melee weapon' : 'Ring', 60)}
				{@render text('cost', 'Cost', '15 gp', 40)}
				{@render text('weight', 'Weight', '3 lb.', 40)}
			</div>
		{:else if g === 'gear'}
			<details open={['weaponKind', 'mastery', 'weaponRanged', 'weaponProperties', 'weaponDamage', 'weaponDamageType', 'weaponTwoHands', 'weaponRange', 'weaponLongRange'].some(v)}>
				<summary>It's a weapon</summary>
				<div class="row">
					{@render select('weaponKind', 'Kind of weapon', Object.entries(WEAPON_KINDS).map(([id, name]) => ({ id, name })), 'Not a weapon')}
					{@render select('mastery', 'Mastery', MASTERIES.map((m) => ({ id: m, name: m })))}
				</div>
				<div class="row">
					{@render text('weaponDamage', 'Damage dice', '1d8', 5)}
					{@render select('weaponDamageType', 'Damage type', DAMAGE_TYPES.map((t) => ({ id: t.toLowerCase(), name: t })))}
					{@render text('weaponTwoHands', 'Dice with two hands, if versatile', '1d10', 5)}
				</div>
				{@render tick('weaponRanged', 'Ranged weapon')}
				<div class="row">
					{@render number('weaponRange', 'Range in feet, if ranged or thrown', 5, 1000)}
					{@render number('weaponLongRange', 'Long range in feet', 5, 1000)}
				</div>
				<fieldset>
					<legend>Properties</legend>
					<div class="ticks">{#each WEAPON_PROPERTIES as p (p)}{@render tick('weaponProperties', skillName(p), p)}{/each}</div>
				</fieldset>
			</details>
			<details open={['armorKind', 'armorBase', 'armorStrength'].some(v)}>
				<summary>It's armor or a shield</summary>
				<div class="row">
					{@render select('armorKind', 'Kind of armor', Object.entries(ARMOR_KINDS).map(([id, name]) => ({ id, name: id === 'shield' ? 'Shield' : name })), 'Not armor')}
					{@render number('armorBase', 'Armor class, without Dexterity', 1, 30)}
					{@render number('armorStrength', 'Strength it needs, if any', 1, 30)}
				</div>
				<p class="mut small">Dexterity is added by itself: all of it in light armor, at most 2 in medium armor, none in heavy armor. A shield gives 2, so leave its numbers empty.</p>
			</details>
			{#if type === 'magic-item'}<p class="mut small">Leave these empty if the item can be several kinds of weapon or armor. Then the player says which one theirs is.</p>{/if}
		{:else if g === 'action'}
			{@render select('actionKind', 'On a turn, using it takes', Object.entries(ACTION_KINDS).map(([id, name]) => ({ id, name })), 'Nothing, or it depends')}
			<p class="mut small">Characters who have it see it under Actions on their sheet.</p>
		{:else if g === 'itemActions'}
			{#key values}<ItemActions {values} />{/key}
			{#if changed}<p class="mut small">These actions are your own. An update of the free rules leaves them alone.</p>{/if}
		{:else if g === 'magic'}
			{@render select('rarity', 'Rarity', RARITIES.map((r) => ({ id: r, name: r })))}
			{@render tick('attunement', 'Requires attunement')}
		{:else if g === 'effects'}
			<details open={Object.keys(values).some((k) => /^(ac|acInArmor|mediumDexCap|training|martial|initiative|initiativeProficiency|hpPerLevel|speedBonus|saveProf|skillProf|save\..*|skill\..*|passive\..*)$/.test(k) && v(k))}>
				<summary>Bonuses on the character sheet</summary>
				<p class="mut small">
					{type === 'magic-item' ? "Saved with the item. Sheets count a magic item's armor class as armor or a shield, but not these bonuses yet." : 'Only bonuses that always apply. Put anything conditional in the summary.'}
				</p>
				<div class="nums">
					{@render number('ac', 'Armor class', -10, 10)}
					{@render number('acInArmor', 'Armor class, only while wearing armor', -10, 10)}
					{@render number('mediumDexCap', 'Most Dexterity that counts in medium armor', 3, 10)}
					{@render number('initiative', 'Initiative', -10, 10)}
					{@render number('hpPerLevel', 'Hit points per level', -5, 5)}
					{@render number('speedBonus', 'Speed (feet)', -60, 60)}
					{@render number('passive.perception', 'Passive Perception', -10, 10)}
					{@render number('passive.insight', 'Passive Insight', -10, 10)}
					{@render number('passive.investigation', 'Passive Investigation', -10, 10)}
				</div>
				{@render tick('initiativeProficiency', 'Adds the proficiency bonus to initiative, like Alert')}
				<fieldset>
					<legend>Armor training and weapons</legend>
					<div class="ticks">
						{#each Object.entries(ARMOR_KINDS) as [id, name] (id)}{@render tick('training', name, id)}{/each}
						{@render tick('martial', 'All martial weapons')}
					</div>
				</fieldset>
				{@render scores('save', 'Saving throw bonuses', -10, 10)}
				<fieldset>
					<legend>Saving throw proficiencies</legend>
					<div class="ticks">{#each ABILITIES as a}{@render tick('saveProf', ABILITY_NAMES[a], a)}{/each}</div>
				</fieldset>
				<fieldset>
					<legend>Skill proficiencies</legend>
					<div class="ticks">{#each Object.keys(SKILLS) as s}{@render tick('skillProf', skillName(s), s)}{/each}</div>
				</fieldset>
				<fieldset>
					<legend>Skill bonuses</legend>
					<div class="nums">{#each Object.keys(SKILLS) as s}{@render number(`skill.${s}`, skillName(s), -10, 10)}{/each}</div>
				</fieldset>
			</details>
		{/if}
	{/each}

	{#if dm}{@render tick('inDdbHomebrew', 'Already made as homebrew in D&D Beyond')}{/if}

	<div class="end">
		<button class="primary">{submit}</button>
		<a href={cancel}>Cancel</a>
		<!-- After Save: Enter in a field uses the form's first button. -->
		{#if changed}<button name="original" value="on">Use the original actions</button>{/if}
	</div>
</form>

<style>
	form, details[open] { display: grid; gap: 16px; }
	/* Current browsers put a fold-out's contents in a box of their own. A separate rule, since older ones would drop a shared one. */
	details[open]::details-content { display: grid; gap: 16px; }
	.row { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); }
	.nums { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); }
	.nums .num { font-size: var(--small); font-weight: 400; align-content: end; }
	.nums input { font-size: 17px; }
	.ticks { display: flex; flex-wrap: wrap; gap: 8px 20px; }
	.tick { display: flex; gap: 8px; align-items: center; font-weight: 400; }
	fieldset { border: 1px solid var(--line); border-radius: 8px; padding: 12px 16px 16px; margin: 0; display: grid; gap: 12px; }
	legend { font-weight: 500; padding: 0 4px; }
	summary { font-weight: 500; cursor: pointer; }
	.bad { margin: 0; padding-left: 20px; }
	.end { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; }
</style>
