import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAliases, loadReferences, loadWorks } from './registry.ts';
import { referenceAliases } from './reference-extras.ts';

test('the browser derives exactly the aliases that the compiler mints', () => {
	const compiled = new Map<string, string[]>();
	for (const [alias, target] of Object.entries(loadAliases())) {
		if (alias.includes('://')) continue;
		compiled.set(target, [...(compiled.get(target) ?? []), alias]);
	}
	const works = new Map(loadWorks().map((work) => [work.key, work]));
	const references = loadReferences();
	assert.ok(references.length > 0);
	for (const ref of references) {
		assert.deepEqual(
			referenceAliases(ref, works.get(ref.work_key)!),
			compiled.get(ref.id)?.sort(),
		);
	}
});
