import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRefIri, parseRefKey, refIri } from './iri.js';
import {
	buildReference,
	compressLocators,
	expandProfile,
	hasLocator,
	indexProfile,
} from './resolve.js';
import { WorkProfiles } from './schema/index.js';
import { fixtureRegistry } from '../src/lib/registry.fixture.js';

// --- Identifiers (ADR-0008) ------------------------------------------------

test('a reference IRI joins the tuple, and the first two colons split it', () => {
	const iri = refIri('quran', 'quran-sura-verse', '2:255');
	assert.equal(iri, 'https://textrefs.org/id/ref/quran:quran-sura-verse:2:255');
	assert.deepEqual(parseRefIri(iri), {
		work: 'quran',
		system: 'quran-sura-verse',
		locator: '2:255',
	});
});

test('a malformed key is rejected, never corrected', () => {
	for (const key of [
		'plato.republic:stephanus',
		'plato.republic:stephanus:',
		'Plato.Republic:stephanus:514a',
		'plato.republic:stephanus:514a.',
		'plato.republic:stephanus:514a.json',
		'plato.republic:stephanus:514/a',
		'plato.republic:stephanus: 514a',
		'plato.republic:stephanus:514α',
		'plato.republic:stephanus:514a\n',
		'dc799d4b-9b17-5d76-85aa-dfd001c5321d',
	]) {
		assert.equal(parseRefKey(key), null, key);
	}
	assert.equal(parseRefIri('https://textrefs.org/id/work/quran'), null);
});

// --- Profiles (ADR-0009) ---------------------------------------------------

test('compression and expansion are inverse', () => {
	const locators = [
		...['1139a1', '1139a2', '1139a3', '1139b1'],
		// A suffix never starts with a superfluous zero.
		...['2.01', '2.011', '2.012', '2.0121', '2.0122', '2.0123', '2'],
		...['PRO.9', 'PRO.10', 'PRO.11', 'Gen.1.pr', '41.2.3a', '0', '10'],
	];
	const profile = compressLocators(locators);
	assert.deepEqual([...expandProfile(profile)].sort(), [...locators].sort());
	assert.deepEqual(profile.runs, [
		{ prefix: '1139a', from: 1, to: 3 },
		{ prefix: '2.0', from: 121, to: 123 },
		{ prefix: 'PRO.', from: 9, to: 11 },
	]);
	const index = indexProfile(profile);
	for (const locator of locators)
		assert.ok(hasLocator(index, locator), locator);
	for (const absent of [
		'1139a0',
		'1139a4',
		'1139a01',
		'2.0120',
		'2.0124',
		'',
	]) {
		assert.ok(!hasLocator(index, absent), absent);
	}
});

test('lookup handles numeric prefixes and overlapping runs', () => {
	const index = indexProfile({
		runs: [
			{ prefix: '12', from: 5, to: 9 },
			{ prefix: '', from: 30, to: 40 },
			{ prefix: '', from: 1, to: 20 },
			{ prefix: '', from: 10, to: 32 },
		],
		locators: [],
	});
	for (const hit of ['1', '20', '21', '40', '125', '129'])
		assert.ok(hasLocator(index, hit), hit);
	for (const miss of ['0', '01', '41', '124', '1210', '12'.repeat(20)])
		assert.ok(!hasLocator(index, miss), miss);
});

test('a locator that names an Object.prototype member is ordinary data', () => {
	const profile = {
		status: 'active' as const,
		created: '2026-01-01',
		modified: '2026-01-01',
		runs: [],
		locators: ['constructor'],
		exceptions: {},
	};
	const index = indexProfile(profile);
	assert.ok(hasLocator(index, 'constructor'));
	assert.ok(!hasLocator(index, 'toString'));
	assert.equal(
		buildReference('w', 's', 'constructor', profile, []).status,
		'active',
	);
});

test('the fixture profiles yield exactly the fixture references', () => {
	const built = fixtureRegistry.profiles.flatMap((doc) =>
		Object.entries(doc.profiles).flatMap(([system, profile]) =>
			[...expandProfile(profile)].map((locator) =>
				buildReference(doc.work_key, system, locator, profile, []),
			),
		),
	);
	const identity = (refs: typeof built) =>
		refs
			.map(({ id, status, superseded_by }) => ({ id, status, superseded_by }))
			.sort((a, b) => (a.id < b.id ? -1 : 1));
	// Locator 2 is deprecated by an exception and stays registered.
	assert.deepEqual(identity(built), identity(fixtureRegistry.references));
});

test('the profile schema enforces membership rules', () => {
	const valid = fixtureRegistry.profiles[0];
	assert.ok(WorkProfiles.safeParse(valid).success);

	const broken = (change: (doc: typeof valid) => void) => {
		const doc = structuredClone(valid);
		change(doc);
		return !WorkProfiles.safeParse(doc).success;
	};
	const key = 'fixture-section';
	assert.ok(
		broken((d) => delete d.profiles[key]),
		'preferred profile',
	);
	assert.ok(
		broken((d) => (d.profiles[key].exceptions['3'] = { status: 'withdrawn' })),
		'exception outside the membership set',
	);
	assert.ok(
		broken((d) => d.profiles[key].runs.push({ prefix: '', from: 9, to: 8 })),
		'from exceeds to',
	);
	assert.ok(
		broken((d) => d.profiles[key].runs.push({ prefix: '/', from: 1, to: 2 })),
		'non-canonical prefix',
	);
	assert.ok(
		broken((d) => d.profiles[key].locators.push('1.json')),
		'non-canonical locator',
	);
});
