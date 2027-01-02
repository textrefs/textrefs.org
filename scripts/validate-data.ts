import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { v5 as uuidv5 } from 'uuid';
import { compileRegistry, printIssues } from './compile.js';
import { mappingIri } from '../standard/iri.js';
import { hasLocator, indexProfile } from '../standard/resolve.js';
import {
	Work,
	CitationSystem,
	CanonicalReference,
	MappingAssertion,
} from '../standard/schema/index.js';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

// The identifier rules below are deliberately a second, independent
// implementation of what the compiler does. Do not "fix" this by importing
// `refIri` or `mappingUuid`: a compiler that checks itself passes whatever it
// does. Two implementations that must agree is the whole check.
const REF_BASE = 'https://textrefs.org/id/ref/';
const MAPPING_NS = 'f16bb214-4241-549d-ad41-7b011f02befb';

const registry = compileRegistry();

let failed = 0;
let checked = 0;

function reportIssue(
	label: string,
	issues: readonly { path: readonly PropertyKey[]; message: string }[],
): void {
	console.error(`✗ ${label}:`);
	printIssues(issues);
	failed++;
}

for (const w of registry.works) {
	const r = Work.safeParse(w);
	checked++;
	if (!r.success) reportIssue(`work/${w.key}`, r.error.issues);
}

for (const s of registry.systems) {
	const r = CitationSystem.safeParse(s);
	checked++;
	if (!r.success) reportIssue(`system/${s.key}`, r.error.issues);
}

for (const ref of registry.references) {
	const r = CanonicalReference.safeParse(ref);
	checked++;
	if (!r.success) {
		reportIssue(`ref/${ref.work_key}/${ref.locator}`, r.error.issues);
		continue;
	}
	const expected = `${REF_BASE}${ref.work_key}:${ref.citation_system_key}:${ref.locator}`;
	if (ref.id !== expected) {
		console.error(`✗ ${ref.id}: identifier is not ${expected}`);
		failed++;
	}
}

// Every public profile expands to exactly the compiled references of its work
// and system (ADR-0009), and the indexed lookup finds each one.
const compiled = new Map<string, Set<string>>();
for (const ref of registry.references) {
	const key = `${ref.work_key}:${ref.citation_system_key}`;
	const locators = compiled.get(key);
	if (locators) locators.add(ref.locator);
	else compiled.set(key, new Set([ref.locator]));
}
for (const doc of registry.profiles) {
	for (const [systemKey, profile] of Object.entries(doc.profiles)) {
		checked++;
		const key = `${doc.work_key}:${systemKey}`;
		const expected = compiled.get(key) ?? new Set<string>();
		compiled.delete(key);
		const points = new Set(profile.locators);
		for (const run of profile.runs) {
			for (let n = run.from; n <= run.to; n++) points.add(run.prefix + n);
		}
		const index = indexProfile(profile);
		const bad = [
			...[...points].filter((p) => !expected.has(p)),
			...[...expected].filter((p) => !points.has(p) || !hasLocator(index, p)),
		];
		if (bad.length > 0) {
			console.error(
				`✗ profile ${key}: ${bad.length} locator(s) differ from the references, e.g. ${bad[0]}`,
			);
			failed++;
		}
	}
}
for (const key of compiled.keys()) {
	console.error(`✗ profile ${key}: missing`);
	failed++;
}

for (const m of registry.mappings) {
	const r = MappingAssertion.safeParse(m);
	checked++;
	if (!r.success) {
		reportIssue(`mapping/${m.id}`, r.error.issues);
		continue;
	}
	const seed = [m.subject, m.relation, m.target.identifier].join('\n');
	const expected = mappingIri(uuidv5(seed, MAPPING_NS));
	if (m.id !== expected) {
		console.error(
			`✗ mapping/${m.id}: UUID not deterministic from seed (expected ${expected})`,
		);
		failed++;
	}
}

// JSON-LD context completeness — every emitted record key MUST resolve to a
// mapped term in public/contexts/v1.jsonld. Unmapped keys are silently dropped
// on RDF expansion, so a missing term is a wire-format bug.
const contextPath = join(projectRoot, 'public', 'contexts', 'v1.jsonld');
const contextDoc = JSON.parse(readFileSync(contextPath, 'utf8')) as {
	'@context': Record<string, unknown>;
};
const mappedKeys = new Set(Object.keys(contextDoc['@context']));

const unmapped = new Set<string>();
function walk(node: unknown): void {
	if (Array.isArray(node)) {
		for (const item of node) walk(item);
		return;
	}
	if (node === null || typeof node !== 'object') return;
	for (const [k, v] of Object.entries(node)) {
		if (!mappedKeys.has(k)) unmapped.add(k);
		walk(v);
	}
}

for (const r of registry.works) walk(r);
for (const r of registry.systems) walk(r);
for (const r of registry.references) walk(r);
for (const r of registry.mappings) walk(r);

if (unmapped.size > 0) {
	console.error(
		`\n✗ JSON-LD context is missing terms for emitted keys: ${[...unmapped].sort().join(', ')}`,
	);
	console.error(`  Add them to ${contextPath} or stop emitting the field.`);
	failed += unmapped.size;
}

// --- Frozen identifiers ------------------------------------------------------
//
// The checks above prove that two implementations agree. They do not prove that
// the registry still publishes the identifiers it published before, because a
// work, a system or a locator can also change or disappear in the source data.
//
// These are data: one reference per citation system, and one mapping per
// relation, because the relation is part of the mapping seed. A failure here is
// not a test to fix. It means that a published citation stopped resolving.
// ADR-0003 allows that for a `draft` record only.
const FROZEN_REFERENCES = [
	'aristotle.nicomachean-ethics:bekker:1103b26',
	'codex-justinianus:codex-book-title-lex-paragraph:4.1.12.pr',
	'confucius.analects:analects-book-chapter:11.3',
	'dante.commedia:dante-cantica-canto-verse:Purg.9.41',
	'dhammapada:dhammapada-chapter-verse:14.1',
	'digest:digest-book-title-lex-paragraph:41.2.3.1',
	'gaius.institutes:gaius-book-paragraph:1.8',
	'homer.iliad:homer-book-line:7.18',
	'hume.enquiry-human-understanding:hume-section-paragraph:1.13',
	'hume.treatise:hume-book-part-section-paragraph:2.2.10.4',
	'justinian.institutes:institutes-book-title-paragraph:2.1.12',
	'laozi.daodejing:daodejing-chapter:61',
	'murasaki-shikibu.genji:genji-chapter:47',
	'new-testament:bible-book-chapter-verse:Luke.1.77',
	'plato.republic:stephanus:509b',
	'quran:quran-sura-verse:2:255',
	'shakespeare.hamlet:shakespeare-act-scene-line:3.1.64',
	'tanakh:bible-book-chapter-verse:Gen.1.1',
	'wittgenstein.philosophical-investigations:integer-section:76',
	'wittgenstein.tractatus:tractatus-proposition:2.0231',
];

// The approved key migration of ADR-0008. Registry CI runs this validator from
// `staging`, so until the `data/` pin moves it accepts the registry before the
// migration and after it, and nothing in between. Remove the old half with that
// pin update; ADR-0008 keeps the table.
const OLD_SYSTEM_KEYS = [
	'bible-book-chapter-verse',
	'integer-section',
	'shakespeare-act-scene-line',
];
const NEW_SYSTEM_KEYS = ['folger', 'masoretic', 'nt-verse', 'section'];

function migrateKey(reference: string): string {
	return reference
		.replace(/^(tanakh):bible-book-chapter-verse:/, '$1:masoretic:')
		.replace(/^(new-testament):bible-book-chapter-verse:/, '$1:nt-verse:')
		.replace(/^([^:]+):integer-section:/, '$1:section:')
		.replace(/^([^:]+):shakespeare-act-scene-line:/, '$1:folger:');
}

const systemKeys = new Set(registry.systems.map((s) => s.key));
const migrated = NEW_SYSTEM_KEYS.some((key) => systemKeys.has(key));
for (const [keys, wanted] of [
	[OLD_SYSTEM_KEYS, !migrated],
	[NEW_SYSTEM_KEYS, migrated],
] as const) {
	for (const key of keys) {
		checked++;
		if (systemKeys.has(key) === wanted) continue;
		console.error(
			`✗ system/${key}: ${wanted ? 'missing' : 'still present'}; the key migration of ADR-0008 is partial`,
		);
		failed++;
	}
}

const FROZEN_MAPPING_IDS: ReadonlyArray<[string, string, string, string]> = [
	[
		'homer.iliad',
		'alternateOf',
		'https://www.wikidata.org/entity/Q8275',
		'158a91fb-ac10-5c1c-b048-1fca5d421289',
	],
	[
		'homer.iliad',
		'isReferencedBy',
		'https://en.wikipedia.org/wiki/Iliad',
		'14fe951b-bb68-5b82-943a-ca122b2bb61b',
	],
];

const referenceIds = new Set(registry.references.map((r) => r.id));
for (const frozen of FROZEN_REFERENCES) {
	checked++;
	const id = REF_BASE + (migrated ? migrateKey(frozen) : frozen);
	if (referenceIds.has(id)) continue;
	console.error(`✗ frozen ${id}: no longer in the registry`);
	failed++;
}

const mappingById = new Map(registry.mappings.map((m) => [m.id, m]));
for (const [work, relation, identifier, uuid] of FROZEN_MAPPING_IDS) {
	checked++;
	const expected = mappingIri(uuid);
	const found = mappingById.get(expected);
	if (!found) {
		console.error(
			`✗ frozen mapping ${work} ${relation} ${identifier}: ${expected} is no longer minted`,
		);
		failed++;
	}
}

console.log(
	`\n${checked - failed}/${checked} records valid (works=${registry.works.length}, systems=${registry.systems.length}, refs=${registry.references.length}, mappings=${registry.mappings.length}); ${FROZEN_REFERENCES.length + FROZEN_MAPPING_IDS.length} frozen identifiers unchanged`,
);
if (failed > 0) process.exit(1);
