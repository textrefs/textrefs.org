import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { citeAlias } from './reference-extras.ts';
import { writeReferenceJson } from '../integrations/reference-json.ts';
import { fixtureRegistry } from './registry.fixture.ts';

const ref = (citation_system_key: string) => ({
	work_key: 'quran',
	citation_system_key,
	locator: '2:255',
});
const work = { preferred_citation_system_key: 'quran-sura-verse' };

test('only a reference under the preferred system has a /cite/ alias', () => {
	assert.equal(citeAlias(ref('quran-sura-verse'), work), 'quran/2:255');
	assert.equal(citeAlias(ref('fluegel'), work), null);
});

test('the build writes one JSON-LD sibling per reference, colons included', () => {
	const root = mkdtempSync(join(tmpdir(), 'textrefs-ref-'));
	try {
		writeReferenceJson(fixtureRegistry.references, root);
		for (const ref of fixtureRegistry.references) {
			const path = new URL(`${ref.id}.json`).pathname;
			const body = JSON.parse(readFileSync(join(root, path), 'utf8'));
			assert.deepEqual(body, {
				'@context': 'https://textrefs.org/contexts/v1.jsonld',
				...ref,
			});
		}
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
