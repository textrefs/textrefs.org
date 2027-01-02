// The migration gate of ADR-0008, on synthetic records. The real registry is in
// one state at a time, so it cannot show that the gate rejects the others.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEY_MIGRATION, keyMigrationErrors } from './key-migration.ts';

/** The registry on one side of the migration, after `change` to its rows. */
function registry(
	side: 'from' | 'to',
	change: (rows: Map<string, string[]>) => void = () => {},
) {
	const rows = new Map<string, string[]>();
	for (const entry of KEY_MIGRATION) {
		for (const work of entry.works) rows.set(work, [entry[side]]);
	}
	change(rows);
	const references = [...rows].flatMap(([work_key, keys]) =>
		keys.map((citation_system_key) => ({ work_key, citation_system_key })),
	);
	const systems = [
		...new Set([
			...KEY_MIGRATION.map((entry) => entry[side]),
			...references.map((r) => r.citation_system_key),
		]),
	].map((key) => ({ key }));
	return { systems, references };
}

test('the table names the 49 works of ADR-0008 once each', () => {
	const works = KEY_MIGRATION.flatMap((entry) => entry.works);
	assert.equal(works.length, 49);
	assert.equal(new Set(works).size, 49);
});

test('the registry passes before the migration and after it', () => {
	assert.deepEqual(keyMigrationErrors(registry('from')), []);
	assert.deepEqual(keyMigrationErrors(registry('to')), []);
});

for (const side of ['from', 'to'] as const) {
	const label = side === 'from' ? 'before' : 'after';

	test(`an unapproved system key fails ${label} the migration`, () => {
		const errors = keyMigrationErrors(
			registry(side, (rows) =>
				rows.set('nietzsche.antichrist', ['unapproved-section']),
			),
		);
		assert.equal(errors.length, 1);
		assert.match(errors[0], /nietzsche\.antichrist.*unapproved-section/);
	});

	test(`an unapproved second system fails ${label} the migration`, () => {
		const errors = keyMigrationErrors(
			registry(side, (rows) =>
				rows.get('nietzsche.antichrist')!.push('unapproved-section'),
			),
		);
		assert.equal(errors.length, 1);
	});

	test(`a missing work fails ${label} the migration`, () => {
		const errors = keyMigrationErrors(
			registry(side, (rows) => rows.delete('shakespeare.hamlet')),
		);
		assert.equal(errors.length, 1);
		assert.match(errors[0], /shakespeare\.hamlet.*no system/);
	});
}

test('a partial migration fails', () => {
	const errors = keyMigrationErrors(
		registry('to', (rows) => rows.set('tanakh', ['bible-book-chapter-verse'])),
	);
	assert.ok(errors.some((e) => e.startsWith('work/tanakh:')));
	assert.ok(errors.some((e) => /still present/.test(e)));
});

test('two works that exchange their approved keys fail', () => {
	const errors = keyMigrationErrors(
		registry('to', (rows) => {
			rows.set('tanakh', ['nt-verse']);
			rows.set('new-testament', ['masoretic']);
		}),
	);
	assert.equal(errors.length, 2);
});
