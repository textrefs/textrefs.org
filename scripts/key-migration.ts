// The approved citation system key migration of ADR-0008.
//
// Registry CI runs `validate-data.ts` from `staging`, so until the `data/` pin
// moves the validator accepts the registry before the migration and after it,
// and nothing in between. Remove this module with that pin update; ADR-0008
// keeps the table.
//
// The rule is exact: a listed work has references under its approved key and
// under no other. That holds for the migration only. Afterwards a work may gain
// a second citation system, such as a Septuagint numbering for `tanakh`.

export const KEY_MIGRATION: ReadonlyArray<{
	from: string;
	to: string;
	works: readonly string[];
}> = [
	{
		from: 'shakespeare-act-scene-line',
		to: 'folger',
		works: [
			'shakespeare.alls-well-that-ends-well',
			'shakespeare.antony-and-cleopatra',
			'shakespeare.as-you-like-it',
			'shakespeare.comedy-of-errors',
			'shakespeare.coriolanus',
			'shakespeare.cymbeline',
			'shakespeare.hamlet',
			'shakespeare.henry-iv-part-1',
			'shakespeare.henry-iv-part-2',
			'shakespeare.henry-v',
			'shakespeare.henry-vi-part-1',
			'shakespeare.henry-vi-part-2',
			'shakespeare.henry-vi-part-3',
			'shakespeare.henry-viii',
			'shakespeare.julius-caesar',
			'shakespeare.king-john',
			'shakespeare.king-lear',
			'shakespeare.loves-labours-lost',
			'shakespeare.macbeth',
			'shakespeare.measure-for-measure',
			'shakespeare.merchant-of-venice',
			'shakespeare.merry-wives-of-windsor',
			'shakespeare.midsummer-nights-dream',
			'shakespeare.much-ado-about-nothing',
			'shakespeare.othello',
			'shakespeare.pericles',
			'shakespeare.richard-ii',
			'shakespeare.richard-iii',
			'shakespeare.romeo-and-juliet',
			'shakespeare.taming-of-the-shrew',
			'shakespeare.tempest',
			'shakespeare.timon-of-athens',
			'shakespeare.titus-andronicus',
			'shakespeare.troilus-and-cressida',
			'shakespeare.twelfth-night',
			'shakespeare.two-gentlemen-of-verona',
			'shakespeare.two-noble-kinsmen',
			'shakespeare.winters-tale',
		],
	},
	{ from: 'bible-book-chapter-verse', to: 'masoretic', works: ['tanakh'] },
	{
		from: 'bible-book-chapter-verse',
		to: 'nt-verse',
		works: ['new-testament'],
	},
	{
		from: 'integer-section',
		to: 'section',
		works: [
			'nietzsche.antichrist',
			'nietzsche.froehliche-wissenschaft',
			'nietzsche.geburt-der-tragoedie',
			'nietzsche.jenseits-von-gut-und-boese',
			'nietzsche.menschliches-allzumenschliches',
			'nietzsche.morgenroete',
			'nietzsche.vermischte-meinungen',
			'nietzsche.wanderer-und-sein-schatten',
			'wittgenstein.philosophical-investigations',
		],
	},
];

type MigrationInput = {
	systems: ReadonlyArray<{ key: string }>;
	references: ReadonlyArray<{ work_key: string; citation_system_key: string }>;
};

/** Whether the registry uses any key that the migration introduces. */
export function isMigrated({ systems }: MigrationInput): boolean {
	const keys = new Set(systems.map((s) => s.key));
	return KEY_MIGRATION.some(({ to }) => keys.has(to));
}

/** The key that replaces `system` for `work`, or `system` itself. */
export function migratedSystemKey(work: string, system: string): string {
	const entry = KEY_MIGRATION.find(
		({ from, works }) => from === system && works.includes(work),
	);
	return entry ? entry.to : system;
}

/** One message for each way the registry departs from the approved table. */
export function keyMigrationErrors(registry: MigrationInput): string[] {
	const migrated = isMigrated(registry);
	const errors: string[] = [];

	const systemKeys = new Set(registry.systems.map((s) => s.key));
	for (const [side, wanted] of [
		['from', !migrated],
		['to', migrated],
	] as const) {
		for (const key of new Set(KEY_MIGRATION.map((entry) => entry[side]))) {
			if (systemKeys.has(key) === wanted) continue;
			errors.push(
				`system/${key}: ${wanted ? 'missing' : 'still present'}; the key migration of ADR-0008 is partial`,
			);
		}
	}

	const used = new Map<string, Set<string>>();
	for (const { work_key, citation_system_key } of registry.references) {
		const keys = used.get(work_key);
		if (keys) keys.add(citation_system_key);
		else used.set(work_key, new Set([citation_system_key]));
	}
	for (const { from, to, works } of KEY_MIGRATION) {
		const expected = migrated ? to : from;
		for (const work of works) {
			const found = [...(used.get(work) ?? [])].sort();
			if (found.length === 1 && found[0] === expected) continue;
			errors.push(
				`work/${work}: references use ${found.join(', ') || 'no system'}; ADR-0008 approves ${expected} only`,
			);
		}
	}
	return errors;
}
