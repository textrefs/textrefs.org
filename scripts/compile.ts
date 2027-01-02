import {
	readFileSync,
	readdirSync,
	writeFileSync,
	mkdirSync,
	existsSync,
} from 'node:fs';
import { join, basename, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { v5 as uuidv5 } from 'uuid';
import { parse as parseYaml } from 'yaml';
import type { z, ZodType } from 'zod';
import {
	Work,
	CitationSystem,
	CanonicalReference,
	MappingAssertion,
	WorkProfiles,
} from '../standard/schema/index.js';
import type { ResolverTargetEntry } from '../standard/schema/canonical-reference.js';
import type { CitationProfile } from '../standard/schema/citation-profile.js';
import { workIri, systemIri, mappingIri, iriToLocal } from '../standard/iri.js';
import {
	assertValidLocator,
	buildReference,
	buildResolverEntry,
	compressLocators,
	deriveLocatorVars,
	expandRange,
} from '../standard/resolve.js';
import { isDraft } from '../src/lib/record-status.js';
import {
	parseSource,
	SystemSource,
	WorkSource,
	type MappingSource,
	type ReferenceSource,
	type SystemBlockSource,
} from './source-schema.js';

const MAPPING_NS = 'f16bb214-4241-549d-ad41-7b011f02befb';

const projectRoot = resolve(process.cwd());
const dataRoot = join(projectRoot, 'data');
const distRoot = join(projectRoot, 'dist');

function listYaml(dir: string): string[] {
	if (!existsSync(dir)) return [];
	return readdirSync(dir)
		.filter((n) => n.endsWith('.yaml'))
		.map((n) => join(dir, n))
		.sort();
}

function mappingUuid(
	subject: string,
	relation: string,
	identifier: string,
): string {
	const seed = [subject, relation, identifier].join('\n');
	return uuidv5(seed, MAPPING_NS);
}

/**
 * Print the indented issue lines of a failed `safeParse`, in the one form both
 * registry gates use.
 *
 * Only the issue lines are shared. The header above them, and what happens
 * after, differ by caller and must: the compiler names the record and throws,
 * because a malformed record must never reach the dump, while
 * `scripts/validate-data.ts` counts the failure and continues, so that one run
 * reports every bad record instead of only the first.
 */
export function printIssues(
	issues: readonly { path: readonly PropertyKey[]; message: string }[],
): void {
	for (const issue of issues) {
		const path = issue.path.map((p) => String(p)).join('.');
		console.error(`    ${path || '(root)'}: ${issue.message}`);
	}
}

/**
 * Validate one compiled record against its canonical schema, or fail the build.
 *
 * Every record type ran this same block before: report the path and message of
 * each issue, then throw. `prefix` names the record the way its IRI does
 * (`ref`, `system`, `work`, `mapping`); `kind` names it the way the thrown
 * error reads. The two differ only for a reference, whose IRI says `ref`.
 */
function parseRecord<S extends ZodType>(
	schema: S,
	record: unknown,
	kind: string,
	prefix: string,
	id: string,
): z.infer<S> {
	const parsed = schema.safeParse(record);
	if (parsed.success) return parsed.data;
	console.error(`✗ ${prefix}/${id}: invalid`);
	printIssues(parsed.error.issues);
	throw new Error(`invalid ${kind}: ${id}`);
}

/**
 * Emit every `CanonicalReference` for one work under one citation system, and
 * the citation profile that describes them (ADR-0009). Also returns the number
 * of skipped resolver entries.
 */
function emitBlockReferences(opts: {
	workKey: string;
	block: SystemBlockSource;
	system: SystemSource;
	status: CitationProfile['status'];
	created: string;
	modified: string;
	outReferences: CanonicalReference[];
}): { profile: CitationProfile; warnings: number } {
	const { workKey, block, system, outReferences } = opts;
	const systemKey = system.key;
	const inherited = {
		status: opts.status,
		created: opts.created,
		modified: opts.modified,
		exceptions: {},
	};
	let warnings = 0;

	const expandedRefs: ReferenceSource[] = (
		block.references_range ?? []
	).flatMap((range) => expandRange(range, system.separator));
	const seenLocators = new Set<string>();
	const allRefs: ReferenceSource[] = [];
	for (const r of [...expandedRefs, ...(block.references ?? [])]) {
		const loc = typeof r === 'string' ? r : r.locator;
		if (seenLocators.has(loc)) continue;
		seenLocators.add(loc);
		allRefs.push(r);
	}

	for (const refSrc of allRefs) {
		const locator = typeof refSrc === 'string' ? refSrc : refSrc.locator;
		assertValidLocator(locator, system);
		const extraResolvers =
			typeof refSrc === 'string' ? [] : (refSrc.extra_resolvers ?? []);
		const vars = deriveLocatorVars(locator, system);
		// The block's resolvers first, then this reference's own extras. A
		// skipped entry warns whichever list it came from: only the first loop
		// counted before, so a hole in a per-reference `extra_resolvers` map
		// stayed silent — the one outcome `applyResolverVars` exists to prevent.
		//
		// Two loops rather than one over a concatenation. Joining the lists
		// reads better and allocates an array per reference, 86k of them, to
		// save four lines. The duplication is the cheaper half of that trade.
		const targets: ResolverTargetEntry[] = [];
		for (const resolver of block.resolvers ?? []) {
			const entry = buildResolverEntry(resolver, vars);
			if (entry) targets.push(entry);
			else warnings++;
		}
		for (const resolver of extraResolvers) {
			const entry = buildResolverEntry(resolver, vars);
			if (entry) targets.push(entry);
			else warnings++;
		}
		outReferences.push(
			parseRecord(
				CanonicalReference,
				buildReference(workKey, systemKey, locator, inherited, targets),
				'reference',
				'ref',
				`${workKey}:${systemKey}:${locator}`,
			),
		);
	}

	const { status, created, modified, exceptions } = inherited;
	return {
		profile: {
			status,
			created,
			modified,
			...compressLocators([...seenLocators]),
			exceptions,
		},
		warnings,
	};
}

/**
 * Emit one work's reified `MappingAssertion` records.
 *
 * Separate from the `alternateOf` / `isReferencedBy` projection onto the Work:
 * that projection drops retired assertions (#45), because an edge carries no
 * status and would advertise a mapping the registry has taken out of use. A
 * record keeps its own status, so every assertion becomes one, retired or not.
 */
function emitMappings(
	src: WorkSource,
	thisWorkIri: string,
	outMappings: MappingAssertion[],
	workByIdentifier: Map<string, string>,
): void {
	for (const mapping of src.mappings ?? []) {
		const uuid = mappingUuid(thisWorkIri, mapping.relation, mapping.identifier);
		const record = {
			id: mappingIri(uuid),
			type: 'MappingAssertion' as const,
			subject: thisWorkIri,
			relation: mapping.relation,
			target: {
				identifier: mapping.identifier,
				...(mapping.conforms_to !== undefined && {
					conforms_to: mapping.conforms_to,
				}),
			},
			source: mapping.source,
			status: mapping.status,
			created: mapping.created,
			modified: mapping.modified,
		};
		outMappings.push(
			parseRecord(MappingAssertion, record, 'mapping', 'mapping', uuid),
		);
		// One external identifier names one work. Two works that claim the same one
		// is an authoring error, whatever the relation.
		const claimant = workByIdentifier.get(mapping.identifier);
		if (claimant !== undefined && claimant !== thisWorkIri) {
			throw new Error(
				`mapping identifier "${mapping.identifier}" is claimed by both ${claimant} and ${thisWorkIri}`,
			);
		}
		workByIdentifier.set(mapping.identifier, thisWorkIri);
	}
}

/**
 * A work's citation system blocks: the preferred one first, then any fallback
 * systems. Each block is emitted against its own citation system, resolvers,
 * and status (ADR-0005).
 */
function systemBlocksOf(
	src: WorkSource,
): Array<{ block: SystemBlockSource; isPreferred: boolean }> {
	return [
		{
			block: {
				citation_system: src.citation_system,
				reference_status: src.reference_status,
				resolvers: src.resolvers,
				references: src.references,
				references_range: src.references_range,
			},
			isPreferred: true,
		},
		...(src.additional_systems ?? []).map((block) => ({
			block,
			isPreferred: false,
		})),
	];
}

export interface CompiledRegistry {
	works: Work[];
	systems: CitationSystem[];
	references: CanonicalReference[];
	mappings: MappingAssertion[];
	/** One document per work, in the order of `works`. */
	profiles: WorkProfiles[];
	warnings: number;
}

export function compileRegistry(dataRootOverride?: string): CompiledRegistry {
	const root = dataRootOverride ?? dataRoot;
	const systems = new Map<string, SystemSource>();
	// A key is the whole identity of a citation system, so two files claiming
	// one is an authoring error, not a merge. `Map.set` would keep the last file
	// read and drop the other without a word.
	const systemFileByKey = new Map<string, string>();
	for (const f of listYaml(join(root, 'systems'))) {
		const src = parseSource(
			SystemSource,
			parseYaml(readFileSync(f, 'utf8')),
			basename(f),
		);
		const firstFile = systemFileByKey.get(src.key);
		if (firstFile !== undefined) {
			throw new Error(
				`citation system key "${src.key}" is declared twice: ${firstFile} and ${basename(f)}`,
			);
		}
		systemFileByKey.set(src.key, basename(f));
		systems.set(src.key, src);
	}

	const workFiles = listYaml(join(root, 'works'));

	const outWorks: Work[] = [];
	const outSystems: CitationSystem[] = [];
	const outReferences: CanonicalReference[] = [];
	const outMappings: MappingAssertion[] = [];
	const outProfiles: WorkProfiles[] = [];
	const workByIdentifier = new Map<string, string>();
	let warnings = 0;

	for (const [key, src] of [...systems].sort(([a], [b]) =>
		a.localeCompare(b),
	)) {
		const record = {
			id: systemIri(key),
			key,
			type: 'CitationSystem' as const,
			preferred_label: src.preferred_label,
			description: src.description,
			locator_regex: src.locator_regex,
			status: src.status,
			created: src.created,
			modified: src.modified,
			...(src.superseded_by ? { superseded_by: src.superseded_by } : {}),
		};
		outSystems.push(
			parseRecord(CitationSystem, record, 'system', 'system', key),
		);
	}

	// Two work files claiming one key is never a merge. The work key is part of
	// every reference identifier (ADR-0008), so the second file would mint the
	// same reference identifiers as the first.
	const workFileByKey = new Map<string, string>();

	for (const file of workFiles) {
		const src = parseSource(
			WorkSource,
			parseYaml(readFileSync(file, 'utf8')),
			basename(file),
		);
		const workKey = src.work.key;
		const firstWorkFile = workFileByKey.get(workKey);
		if (firstWorkFile !== undefined) {
			throw new Error(
				`work key "${workKey}" is declared twice: ${firstWorkFile} and ${basename(file)}`,
			);
		}
		workFileByKey.set(workKey, basename(file));
		const thisWorkIri = workIri(workKey);
		const systemKey = src.citation_system;

		// Direct mapping edges (prov:alternateOf / dcterms:isReferencedBy via
		// the context, ADR-0006) projected from the work's mapping assertions,
		// in addition to the reified MappingAssertion records below. Keyed off
		// the relation enum so adding a relation needs no branch here.
		// A retired assertion does not project: the edge carries no status, so
		// it would advertise a mapping the registry has taken out of use (#45).
		const mappingEdges: Record<MappingSource['relation'], string[]> = {
			alternateOf: [],
			isReferencedBy: [],
		};
		for (const m of src.mappings ?? []) {
			if (RETIRED_STATUSES.has(m.status)) continue;
			mappingEdges[m.relation].push(m.identifier);
		}

		const workRecord = {
			id: thisWorkIri,
			key: workKey,
			type: 'Work' as const,
			preferred_label: src.work.preferred_label,
			...(src.work.alternative_labels
				? { alternative_labels: src.work.alternative_labels }
				: {}),
			// The top-level `citation_system:` block is the preferred one
			// (ADR-0005); the bare `/cite/{work}/{locator}` alias resolves under it.
			preferred_citation_system_key: systemKey,
			status: src.work.status,
			created: src.work.created,
			modified: src.work.modified,
			...(src.work.superseded_by
				? { superseded_by: src.work.superseded_by }
				: {}),
			...(src.work.creators ? { creators: src.work.creators } : {}),
			...Object.fromEntries(
				Object.entries(mappingEdges).filter(([, targets]) => targets.length),
			),
		};
		outWorks.push(parseRecord(Work, workRecord, 'work', 'work', workKey));

		emitMappings(src, thisWorkIri, outMappings, workByIdentifier);

		const profiles: Record<string, CitationProfile> = {};
		for (const { block, isPreferred } of systemBlocksOf(src)) {
			const system = systems.get(block.citation_system);
			if (!system) {
				throw new Error(
					`${basename(file)}: references unknown citation_system "${block.citation_system}"`,
				);
			}
			const emitted = emitBlockReferences({
				workKey,
				block,
				system,
				// The preferred block inherits the work's status; a fallback block
				// defaults to `draft`, never to the work's status, so adding a
				// system to an active work never promotes data by inheritance
				// (ADR-0005).
				status:
					block.reference_status ?? (isPreferred ? src.work.status : 'draft'),
				created: src.work.created,
				modified: src.work.modified,
				outReferences,
			});
			warnings += emitted.warnings;
			profiles[system.key] = emitted.profile;
		}
		outProfiles.push(
			parseRecord(
				WorkProfiles,
				{
					work_key: workKey,
					preferred_citation_system_key: systemKey,
					profiles,
				},
				'citation profile',
				'profile',
				workKey,
			),
		);
	}

	outWorks.sort((a, b) => a.key.localeCompare(b.key));
	outProfiles.sort((a, b) => a.work_key.localeCompare(b.work_key));
	// By code unit: an identifier is ASCII, and the order of the published dump
	// must not depend on the ICU build of the host.
	outReferences.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
	outMappings.sort((a, b) => a.id.localeCompare(b.id));

	enforceRegistryInvariants({
		works: outWorks,
		systems: outSystems,
		references: outReferences,
		mappings: outMappings,
	});

	return {
		works: outWorks,
		systems: outSystems,
		references: outReferences,
		mappings: outMappings,
		profiles: outProfiles,
		warnings,
	};
}

type StatusRecord = {
	id: string;
	status: string;
	superseded_by?: string;
};

const TOMBSTONE_STATUSES = new Set(['withdrawn', 'blocked']);
// ADR-0004: deprecated, withdrawn and blocked are the states for records that
// have left active use.
const RETIRED_STATUSES = new Set(['deprecated', 'withdrawn', 'blocked']);

function enforceRegistryInvariants(reg: {
	works: Work[];
	systems: CitationSystem[];
	references: CanonicalReference[];
	mappings: MappingAssertion[];
}): void {
	const all: StatusRecord[] = [
		...reg.works,
		...reg.systems,
		...reg.references,
		...reg.mappings,
	];

	const tombstoneIris = new Set<string>();
	for (const r of all) {
		if (TOMBSTONE_STATUSES.has(r.status)) tombstoneIris.add(r.id);
	}

	const errors: string[] = [];

	// superseded_by carries the successor of a record that has left active use.
	// A record still in use has none.
	for (const r of all) {
		if (r.superseded_by !== undefined && !RETIRED_STATUSES.has(r.status)) {
			errors.push(
				`${r.id}: superseded_by is only allowed on deprecated/withdrawn/blocked records (status: ${r.status})`,
			);
		}
	}

	// A reference that is not itself a tombstone MUST NOT point at a tombstoned
	// work or system — those break resolution. Successor links are carried by
	// the tombstoned record's own superseded_by field (dcterms:isReplacedBy),
	// not by MappingAssertions, which are reserved for work-level equivalence.
	for (const ref of reg.references) {
		if (TOMBSTONE_STATUSES.has(ref.status)) continue;
		const refWorkIri = workIri(ref.work_key);
		const refSystemIri = systemIri(ref.citation_system_key);
		if (tombstoneIris.has(refWorkIri))
			errors.push(
				`${ref.id}: live reference points at tombstoned work ${refWorkIri}`,
			);
		if (tombstoneIris.has(refSystemIri))
			errors.push(
				`${ref.id}: live reference points at tombstoned system ${refSystemIri}`,
			);
	}

	// Status dependency rules — ADR-0004's general rule (an active record MUST
	// NOT depend on a draft one), specialised by ADR-0005:
	//
	//   an active reference requires an active work AND an active citation
	//     system for its own citation_system_key;
	//   an active work requires an active preferred citation system.
	//
	// A work MAY additionally carry draft fallback systems and draft references
	// without being downgraded — the status of a fallback never touches the work.
	const statusByIri = new Map<string, string>();
	for (const r of [...reg.works, ...reg.systems])
		statusByIri.set(r.id, r.status);
	const systemKeys = new Set(reg.systems.map((s) => s.key));

	for (const work of reg.works) {
		const key = work.preferred_citation_system_key;
		if (!systemKeys.has(key)) {
			errors.push(
				`${work.id}: preferred_citation_system_key "${key}" is not a known CitationSystem`,
			);
			continue;
		}
		const preferredIri = systemIri(key);
		if (!TOMBSTONE_STATUSES.has(work.status) && tombstoneIris.has(preferredIri))
			errors.push(
				`${work.id}: live work points at tombstoned preferred citation system ${preferredIri}`,
			);
		const preferredStatus = statusByIri.get(preferredIri);
		if (work.status === 'active' && preferredStatus !== 'active')
			errors.push(
				`${work.id}: active work requires an active preferred citation system, but ${preferredIri} is ${preferredStatus}`,
			);
	}

	for (const ref of reg.references) {
		if (ref.status !== 'active') continue;
		const refWorkIri = workIri(ref.work_key);
		const refSystemIri = systemIri(ref.citation_system_key);
		const workStatus = statusByIri.get(refWorkIri);
		const systemStatus = statusByIri.get(refSystemIri);
		if (workStatus !== 'active')
			errors.push(
				`${ref.id}: active reference requires an active work, but ${refWorkIri} is ${workStatus ?? 'missing'}`,
			);
		if (systemStatus !== 'active')
			errors.push(
				`${ref.id}: active reference requires an active citation system, but ${refSystemIri} is ${systemStatus ?? 'missing'}`,
			);
	}

	for (const mapping of reg.mappings) {
		if (mapping.status !== 'active') continue;
		const subjectStatus = statusByIri.get(mapping.subject);
		if (subjectStatus !== 'active')
			errors.push(
				`${mapping.id}: active mapping requires an active subject work, but ${mapping.subject} is ${subjectStatus ?? 'missing'}`,
			);
	}

	if (errors.length > 0) {
		for (const e of errors) console.error(`✗ ${e}`);
		throw new Error(
			`${errors.length} registry invariant violation(s); fix the offending records:\n${errors
				.map((e) => `  - ${e}`)
				.join('\n')}`,
		);
	}
}

export function readPackageVersion(): string {
	const pkgPath = join(projectRoot, 'package.json');
	const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { version: string };
	return pkg.version;
}

/**
 * The registry version as the data package spells it: SemVer with no leading
 * `v`, per `standard/versioning.md`. One function so the descriptor and the
 * `/dump/` page can never disagree about the form.
 */
export function packageVersion(version: string): string {
	return version.replace(/^v/, '');
}

type ResourceSpec = {
	name: string;
	filename: string;
	format: string;
	mediatype: string;
	/** Set for a file that is published gzipped. */
	compression?: 'gz';
	/**
	 * The pre-serialised body, before compression.
	 */
	body: string;
};

export interface ResourceDescriptor {
	name: string;
	path: string;
	profile: 'data-resource';
	format: string;
	mediatype: string;
	compression?: 'gz';
	encoding: 'utf-8';
	bytes: number;
	hash: string;
}

function jsonlBody(records: ReadonlyArray<unknown>): string {
	return records.length === 0
		? ''
		: records.map((r) => JSON.stringify(r)).join('\n') + '\n';
}

/**
 * The four `/dump/` resources, declared once, in descriptor order.
 *
 * `body` is a thunk rather than a string because the two consumers need
 * different halves of this list. `DUMP_MANIFEST` below is the file list alone,
 * which `/dump/index.astro` renders during `astro build`; forcing the bodies
 * there would serialise and hash ~90 MB that `scripts/compile.ts` then
 * serialises and hashes again. `dumpResources` is the same list with every
 * thunk called.
 */
const DUMP_SPECS: ReadonlyArray<{
	name: string;
	filename: string;
	format: string;
	mediatype: string;
	/**
	 * The references file is the only one that grows with every reference, and
	 * GitHub Pages limits the whole site to 1 GB.
	 */
	compression?: 'gz';
	body: (registry: CompiledRegistry) => string;
}> = [
	{
		name: 'works',
		filename: 'works.jsonl',
		format: 'jsonl',
		mediatype: 'application/x-ndjson',
		body: (r) => jsonlBody(r.works),
	},
	{
		name: 'citation-systems',
		filename: 'citation-systems.jsonl',
		format: 'jsonl',
		mediatype: 'application/x-ndjson',
		body: (r) => jsonlBody(r.systems),
	},
	{
		name: 'references',
		filename: 'references.jsonl.gz',
		format: 'jsonl',
		mediatype: 'application/x-ndjson',
		compression: 'gz',
		body: (r) => jsonlBody(r.references),
	},
	{
		name: 'mappings',
		filename: 'mappings.jsonl',
		format: 'jsonl',
		mediatype: 'application/x-ndjson',
		body: (r) => jsonlBody(r.mappings),
	},
];

/**
 * What `/dump/` publishes, without any body. Derived from `DUMP_SPECS`, so it
 * cannot drift from what `dumpResources` actually writes.
 */
export const DUMP_MANIFEST = DUMP_SPECS.map(({ name, filename, format }) => ({
	name,
	filename,
	format,
}));

/**
 * Every `/dump/` resource body, in descriptor order. Pure — `writeDump` does
 * the I/O — so the resource set, its media types, and its bodies are testable
 * without a filesystem.
 */
export function dumpResources(registry: CompiledRegistry): ResourceSpec[] {
	return DUMP_SPECS.map((spec) => ({
		name: spec.name,
		filename: spec.filename,
		format: spec.format,
		mediatype: spec.mediatype,
		...(spec.compression ? { compression: spec.compression } : {}),
		body: spec.body(registry),
	}));
}

/** The bytes of one resource as published, after any compression. */
export function resourceBytes(spec: ResourceSpec): Buffer {
	const body = Buffer.from(spec.body, 'utf8');
	return spec.compression === 'gz' ? gzipSync(body, { level: 9 }) : body;
}

/**
 * The Frictionless descriptor of one published file: the byte count and the
 * `sha256:` hash that a consumer recomputes to verify a download. Both describe
 * the file as downloaded, so for a gzipped file they describe the gzip.
 */
export function describeResource(
	spec: ResourceSpec,
	bytes: Buffer = resourceBytes(spec),
): ResourceDescriptor {
	return {
		name: spec.name,
		path: spec.filename,
		profile: 'data-resource',
		format: spec.format,
		mediatype: spec.mediatype,
		...(spec.compression ? { compression: spec.compression } : {}),
		encoding: 'utf-8',
		bytes: bytes.length,
		hash: `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
	};
}

/**
 * The Frictionless data package that describes the whole `/dump/` directory.
 * Pure, so that `/dump/index.html` can render the same descriptor that
 * `/dump/datapackage.json` publishes, from the same registry, and neither can
 * drift from the other.
 *
 * `created` is a parameter rather than a `new Date()` call, because a caller
 * that only reads the descriptor must not depend on the clock.
 */
export function datapackageDescriptor(
	resources: ReadonlyArray<ResourceDescriptor>,
	version: string,
	created: string,
) {
	return {
		profile: 'data-package',
		name: 'textrefs-registry',
		title: 'TextRefs Registry',
		version: packageVersion(version),
		created,
		homepage: 'https://textrefs.org',
		licenses: [
			{
				name: 'CC0-1.0',
				path: 'https://creativecommons.org/publicdomain/zero/1.0/',
				title: 'Creative Commons Zero v1.0 Universal',
			},
		],
		resources,
	};
}

/** The filename of the descriptor itself, which no resource entry describes. */
export const DATAPACKAGE_FILENAME = 'datapackage.json';

/**
 * One `/cite/` redirect page, in 370 bytes.
 *
 * Four things earn their place, and nothing else does. The refresh performs the
 * redirect, because GitHub Pages serves no `Location` header. The canonical
 * link states the target for a client that ignores the refresh. The title and
 * the `lang` attribute keep the page at the WCAG 2.2 AA baseline the site
 * holds everywhere else (SC 2.4.2 and SC 3.1.1). The paragraph gives a person
 * a link to follow when nothing redirects them.
 *
 * `<html>`, `<head>` and `<body>` are implied and left out. The target is
 * spelled twice, not three times: as the link text it added 44 bytes a page,
 * and the reader already has it in the address bar.
 *
 * `target` is always a site path that `iriToLocal` produced, so it holds a
 * record type and a key in the restricted spelling of ADR-0008, and it needs no
 * escaping.
 *
 * ADR-0003: an alias of a draft record is `noindex`, exactly like the record it
 * redirects to.
 */
export function citeRedirectHtml(target: string, noindex: boolean): string {
	return (
		'<!doctype html><html lang="en"><meta charset="utf-8">' +
		'<title>Redirecting</title>' +
		`<meta http-equiv="refresh" content="0;url=${target}">` +
		`<link rel="canonical" href="${target}">` +
		(noindex ? '<meta name="robots" content="noindex">' : '') +
		`<p>Redirecting to <a href="${target}">the record</a>.`
	);
}

/**
 * Write `dist/cite/{work}/{locator}/index.html` for every reference under the
 * preferred citation system of its work (ADR-0005, as amended by ADR-0008).
 *
 * These pages are output, not routes. Writing them here, after `astro build`,
 * costs a `writeFileSync` per alias and hides them from the Astro render
 * pipeline and from Pagefind. `/dump/` already works this way.
 *
 * A draft target is `noindex`. The rule matches `draftRecordIris` in
 * `src/lib/sitemap.ts`, which keeps the same pages out of the sitemap.
 *
 * Returns the number of pages written. `citeRootOverride` exists for the tests,
 * like `dataRootOverride` on `compileRegistry`.
 */
export function writeCiteRedirects(
	registry: CompiledRegistry,
	citeRootOverride?: string,
): number {
	const preferredSystem = new Map(
		registry.works.map((w) => [w.key, w.preferred_citation_system_key]),
	);
	const citeDir = citeRootOverride ?? join(distRoot, 'cite');
	let written = 0;
	for (const ref of registry.references) {
		if (preferredSystem.get(ref.work_key) !== ref.citation_system_key) continue;
		const dir = join(citeDir, ref.work_key, ref.locator);
		mkdirSync(dir, { recursive: true });
		writeFileSync(
			join(dir, 'index.html'),
			citeRedirectHtml(iriToLocal(ref.id), isDraft(ref.status)),
		);
		written++;
	}
	return written;
}

function writeDump(registry: CompiledRegistry, version: string): void {
	const dumpDir = join(distRoot, 'dump');
	mkdirSync(dumpDir, { recursive: true });

	const resources = dumpResources(registry).map((spec) => {
		const bytes = resourceBytes(spec);
		writeFileSync(join(dumpDir, spec.filename), bytes);
		return describeResource(spec, bytes);
	});

	writeFileSync(
		join(dumpDir, DATAPACKAGE_FILENAME),
		JSON.stringify(
			datapackageDescriptor(resources, version, new Date().toISOString()),
			null,
			2,
		) + '\n',
	);
}

const isCliEntry =
	import.meta.url === `file://${process.argv[1]}` ||
	process.argv[1]?.endsWith('compile.ts');

if (isCliEntry) {
	const registry = compileRegistry();
	const version = readPackageVersion();
	writeDump(registry, version);
	const redirects = writeCiteRedirects(registry);
	const totalRecords =
		registry.works.length +
		registry.systems.length +
		registry.references.length +
		registry.mappings.length;
	console.log(
		`✓ compiled ${registry.systems.length} system(s), ${registry.works.length} work(s), ${registry.references.length} reference(s), ${registry.mappings.length} mapping(s); ${redirects} /cite/ redirect(s); ${totalRecords} records in dump`,
	);
	if (registry.warnings > 0) {
		console.warn(
			`  (${registry.warnings} resolver entry(ies) skipped — missing template variable or url_by key)`,
		);
	}
}
