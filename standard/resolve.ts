// How a citation profile becomes references, in one place.
//
// A profile is the compact membership rule of one work under one citation
// system (ADR-0009). Everything that turns a profile and a locator into a
// record is here: range expansion, membership, resolver targets, and the record.
//
// This module holds no file access and no Zod, and it imports types only from
// modules that do. `src/lib/find.ts` ships it to the browser.
import type { Status } from './schema/common.js';
import type {
	CanonicalReference,
	ResolverTargetEntry,
} from './schema/canonical-reference.js';
import type { CitationProfile } from './schema/citation-profile.js';
import type {
	ReferenceRangeSource as ReferenceRange,
	ResolverEntrySource as ResolverEntry,
	SystemSource,
} from '../scripts/source-schema.js';
import { isCanonicalLocator, refIri } from './iri.js';

// Specification §9: a published `license` is the canonical SPDX IRI, and the
// authored SPDX id is the part after this prefix. `src/lib/license.ts` reverses
// this to render the id.
export const SPDX_LICENSE_BASE = 'https://spdx.org/licenses/';

// ---------------------------------------------------------------------------
// Membership
// ---------------------------------------------------------------------------

/**
 * Split a locator into a literal prefix and its longest canonical decimal
 * suffix, or `null` when it has none. `2.0121` is `2.0` and 121: a run appends
 * plain integers, so the suffix never starts with a superfluous zero.
 */
function splitSuffix(locator: string): { prefix: string; n: number } | null {
	const m = /^(.*?)(0|[1-9]\d*)$/.exec(locator);
	if (!m) return null;
	const n = Number(m[2]);
	return Number.isSafeInteger(n) ? { prefix: m[1], n } : null;
}

/** A shorter sequence takes fewer bytes as single locators. */
const MIN_RUN = 3;

/** Compress a locator list into the runs and single locators of a profile. */
export function compressLocators(
	locators: readonly string[],
): Pick<CitationProfile, 'runs' | 'locators'> {
	const singles: string[] = [];
	const byPrefix = new Map<string, Set<number>>();
	for (const locator of locators) {
		const split = splitSuffix(locator);
		if (!split) {
			singles.push(locator);
			continue;
		}
		const group = byPrefix.get(split.prefix);
		if (group) group.add(split.n);
		else byPrefix.set(split.prefix, new Set([split.n]));
	}

	const runs: CitationProfile['runs'] = [];
	for (const [prefix, group] of byPrefix) {
		const numbers = [...group].sort((a, b) => a - b);
		for (let i = 0; i < numbers.length;) {
			let end = i;
			while (numbers[end + 1] === numbers[end] + 1) end++;
			if (end - i + 1 >= MIN_RUN) {
				runs.push({ prefix, from: numbers[i], to: numbers[end] });
			} else {
				for (let j = i; j <= end; j++) singles.push(`${prefix}${numbers[j]}`);
			}
			i = end + 1;
		}
	}
	return { runs, locators: singles };
}

/** Every locator of a profile, each one once. */
export function expandProfile(
	profile: Pick<CitationProfile, 'runs' | 'locators'>,
): Set<string> {
	const out = new Set(profile.locators);
	for (const { prefix, from, to } of profile.runs) {
		for (let n = from; n <= to; n++) out.add(`${prefix}${n}`);
	}
	return out;
}

/** A profile prepared for lookup. Build it once and keep it. */
export interface ProfileIndex {
	singles: ReadonlySet<string>;
	/** Merged, disjoint intervals in ascending order, by literal prefix. */
	runs: ReadonlyMap<string, readonly (readonly [number, number])[]>;
}

export function indexProfile(
	profile: Pick<CitationProfile, 'runs' | 'locators'>,
): ProfileIndex {
	const grouped = new Map<string, [number, number][]>();
	for (const { prefix, from, to } of profile.runs) {
		const group = grouped.get(prefix);
		if (group) group.push([from, to]);
		else grouped.set(prefix, [[from, to]]);
	}
	for (const [prefix, intervals] of grouped) {
		intervals.sort((a, b) => a[0] - b[0]);
		const merged: [number, number][] = [];
		for (const [from, to] of intervals) {
			const last = merged.at(-1);
			if (last && from <= last[1]) last[1] = Math.max(last[1], to);
			else merged.push([from, to]);
		}
		grouped.set(prefix, merged);
	}
	return { singles: new Set(profile.locators), runs: grouped };
}

/**
 * Whether a profile registers a locator. Exact, with no normalisation.
 *
 * A prefix can itself end in a digit, so `2.0121` is tested as `2.012` + 1,
 * `2.01` + 21 and `2.0` + 121. No run is ever expanded.
 */
export function hasLocator(index: ProfileIndex, locator: string): boolean {
	if (index.singles.has(locator)) return true;
	for (let i = locator.length - 1; i >= 0; i--) {
		const digit = locator[i];
		if (digit < '0' || digit > '9') return false;
		if (digit === '0' && i < locator.length - 1) continue;
		const n = Number(locator.slice(i));
		if (!Number.isSafeInteger(n)) return false;
		const intervals = index.runs.get(locator.slice(0, i));
		if (!intervals) continue;
		let low = 0;
		let high = intervals.length - 1;
		while (low <= high) {
			const mid = (low + high) >> 1;
			const [from, to] = intervals[mid];
			if (n < from) high = mid - 1;
			else if (n > to) low = mid + 1;
			else return true;
		}
	}
	return false;
}

// ---------------------------------------------------------------------------
// Locators
// ---------------------------------------------------------------------------

// `sep` is the citation system's `separator`. It joins the parts of a multi-part
// locator; `bekker` and `stephanus` have no separator between theirs.
export function expandRange(range: ReferenceRange, sep: string): string[] {
	switch (range.kind) {
		case 'integer': {
			const out: string[] = [];
			for (let i = range.from; i <= range.to; i++) out.push(String(i));
			return out;
		}
		case 'book_line': {
			const out: string[] = [];
			for (let b = 1; b <= range.counts.length; b++) {
				const lines = range.counts[b - 1];
				for (let l = 1; l <= lines; l++) out.push(`${b}${sep}${l}`);
			}
			return out;
		}
		case 'book_chapter': {
			const out: string[] = [];
			for (let b = 1; b <= range.counts.length; b++) {
				const chapters = range.counts[b - 1];
				for (let c = 1; c <= chapters; c++) out.push(`${b}${sep}${c}`);
			}
			return out;
		}
		case 'book_chapter_verse': {
			const out: string[] = [];
			for (let ch = 1; ch <= range.counts.length; ch++) {
				const verses = range.counts[ch - 1];
				for (let v = 1; v <= verses; v++)
					out.push([range.book, ch, v].join(sep));
			}
			return out;
		}
		case 'chapter_verse': {
			const out: string[] = [];
			for (let ch = 1; ch <= range.counts.length; ch++) {
				const verses = range.counts[ch - 1];
				for (let v = 1; v <= verses; v++) out.push(`${ch}${sep}${v}`);
			}
			return out;
		}
		case 'bekker': {
			const out: string[] = [];
			const seen = new Set<string>();
			for (const [from, to] of range.page_ranges) {
				for (let p = from; p <= to; p++) {
					for (const col of ['a', 'b']) {
						for (let l = 1; l <= range.lines_per_column; l++) {
							const loc = `${p}${col}${l}`;
							if (!seen.has(loc)) {
								seen.add(loc);
								out.push(loc);
							}
						}
					}
				}
			}
			return out;
		}
		case 'stephanus': {
			const sections = range.sections ?? ['a', 'b', 'c', 'd', 'e'];
			const out: string[] = [];
			for (let p = range.page_range[0]; p <= range.page_range[1]; p++) {
				for (const s of sections) out.push(`${p}${s}`);
			}
			return out;
		}
	}
}

const ROMAN_NUMERALS: Array<[number, string]> = [
	[1000, 'M'],
	[900, 'CM'],
	[500, 'D'],
	[400, 'CD'],
	[100, 'C'],
	[90, 'XC'],
	[50, 'L'],
	[40, 'XL'],
	[10, 'X'],
	[9, 'IX'],
	[5, 'V'],
	[4, 'IV'],
	[1, 'I'],
];

function toRoman(n: number): string {
	let out = '';
	let v = n;
	for (const [value, sym] of ROMAN_NUMERALS) {
		while (v >= value) {
			out += sym;
			v -= value;
		}
	}
	return out;
}

/** Reject a locator that the identifier or its citation system cannot carry. */
export function assertValidLocator(
	locator: string,
	system: Pick<SystemSource, 'key' | 'locator_regex'>,
): void {
	if (!new RegExp(system.locator_regex).test(locator)) {
		throw new Error(
			`${system.key}: locator "${locator}" does not match locator_regex`,
		);
	}
	if (!isCanonicalLocator(locator)) {
		throw new Error(
			`${system.key}: locator "${locator}" cannot be part of an identifier; use ASCII letters, digits and . _ : - only, start with a letter or a digit, and do not end in "." or ".json"`,
		);
	}
}

// ---------------------------------------------------------------------------
// Resolver targets
// ---------------------------------------------------------------------------

export function deriveLocatorVars(
	locator: string,
	system: SystemSource,
): Record<string, string> {
	const re = new RegExp(system.locator_regex);
	const m = locator.match(re);
	// Null-prototype: variable names come from named capture groups and their
	// values from locators, both author-controlled. On a plain object a name
	// like `constructor` or `toString` would resolve up the prototype chain and
	// expand into a URL instead of being treated as absent.
	const vars: Record<string, string> = Object.create(null);
	if (m?.groups) {
		for (const [k, v] of Object.entries(m.groups)) {
			if (v === undefined) continue;
			vars[k] = v;
			if (/^\d+$/.test(v)) {
				vars[`${k}02`] = v.padStart(2, '0');
				vars[`${k}03`] = v.padStart(3, '0');
				vars[`${k}04`] = v.padStart(4, '0');
				const n = Number(v);
				if (n >= 1 && n <= 3999) vars[`${k}Roman`] = toRoman(n);
			}
		}
		// `verseGlobal`: cumulative verse index across chapters. Emitted only
		// when the system declares per-chapter sizes and the locator has both
		// `chapter` and `verse` numeric groups. Used by resolvers (e.g.
		// palikanon.com) whose anchors use a single 1..N counter.
		const chStr = vars.chapter;
		const vsStr = vars.verse;
		if (
			system.chapter_sizes &&
			chStr !== undefined &&
			vsStr !== undefined &&
			/^\d+$/.test(chStr) &&
			/^\d+$/.test(vsStr)
		) {
			const ch = Number(chStr);
			const vs = Number(vsStr);
			if (ch >= 1 && ch <= system.chapter_sizes.length) {
				let offset = 0;
				for (let i = 0; i < ch - 1; i++) offset += system.chapter_sizes[i];
				vars.verseGlobal = String(offset + vs);
			}
		}
	}
	return vars;
}

function expandTemplate(
	tpl: string,
	vars: Record<string, string>,
): string | null {
	let missing = false;
	const out = tpl.replace(
		/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g,
		(_, name: string) => {
			if (vars[name] === undefined) {
				missing = true;
				return '';
			}
			return vars[name];
		},
	);
	return missing ? null : out;
}

/**
 * Bind a resolver's `vars` on top of the locator-derived variables. Each entry
 * translates one canonical value into the provider's own spelling — OSIS `John`
 * into die-bibel.de's USFM `JHN`. A source value with no entry in the map is
 * treated exactly like a missing template variable: the caller skips the
 * resolver for this reference and warns, so a hole in a book table shows up in
 * the build output instead of silently emitting a wrong URL.
 */
function applyResolverVars(
	resolver: ResolverEntry,
	vars: Record<string, string>,
): Record<string, string> | null {
	if (!resolver.vars) return vars;
	const out: Record<string, string> = Object.assign(Object.create(null), vars);
	for (const [name, spec] of Object.entries(resolver.vars)) {
		if (Object.hasOwn(vars, name)) {
			throw new Error(
				`resolver var "${name}" shadows a locator-derived variable; give the mapped value its own name`,
			);
		}
		const source = vars[spec.from];
		if (source === undefined) return null;
		// `map` is parsed YAML, so own-property only: a locator value of
		// `toString` must miss the map, not inherit Object.prototype's method.
		if (!Object.hasOwn(spec.map, source)) return null;
		out[name] = spec.map[source];
	}
	return out;
}

export function buildResolverEntry(
	resolver: ResolverEntry,
	locatorVars: Record<string, string>,
): ResolverTargetEntry | null {
	const vars = applyResolverVars(resolver, locatorVars);
	if (!vars) return null;
	let url: string | null = null;
	if (resolver.url) {
		url = expandTemplate(resolver.url, vars);
	} else if (resolver.url_by) {
		const byVars = Object.keys(resolver.url_by);
		if (byVars.length !== 1) return null;
		const byVar = byVars[0];
		const key = vars[byVar];
		if (key === undefined) return null;
		const byMap = resolver.url_by[byVar];
		url = Object.hasOwn(byMap, key) ? (byMap[key] ?? null) : null;
	}
	if (!url) return null;
	// TypeScript checks every field name and value below, rather than deferring
	// a typo to `safeParse`. The assignment order is the published key order,
	// and therefore the byte order of the JSONL dump: do not reorder these
	// lines.
	//
	// Assignment rather than one object literal of conditional spreads. The
	// literal reads better, but each `...(cond && { k: v })` allocates a
	// throwaway object, and this runs 172k times per compile — measured at 3x
	// the cost of the assignments for no gain, since the type below checks
	// these just as well.
	//
	// `Pick<…, 'url'>` keeps `url` required, so dropping it from the initialiser
	// is a compile error. `access` cannot be covered the same way: it is
	// required too, but it is assigned fifth to hold the key order, and
	// TypeScript does not let a narrowed property satisfy a required one — no
	// arrangement of guards makes the object assignable without the cast. So
	// the cast asserts exactly one thing, that `access` was assigned. It is
	// assigned unconditionally three lines down, and `CanonicalReference`
	// rejects the record on the first reference if that ever stops being true.
	const entry: Pick<ResolverTargetEntry, 'url'> & Partial<ResolverTargetEntry> =
		{ url };
	if (resolver.language !== undefined) entry.language = resolver.language;
	if (resolver.edition !== undefined) entry.edition = resolver.edition;
	if (resolver.provider !== undefined) entry.provider = resolver.provider;
	entry.access = resolver.access ?? 'unknown';
	// Emit the canonical SPDX IRI so dcterms:license has a single IRI-typed
	// range in the JSON-LD output.
	if (resolver.license !== undefined)
		entry.license = `${SPDX_LICENSE_BASE}${resolver.license}`;
	if (resolver.license_url !== undefined)
		entry.license_url = resolver.license_url;
	if (resolver.last_checked !== undefined)
		entry.last_checked = resolver.last_checked;
	return entry as ResolverTargetEntry;
}

// ---------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------

/**
 * One `CanonicalReference`. It inherits the status and the dates of its profile;
 * an exception overrides the status and supplies any successor.
 *
 * The member order is the published key order of the JSONL dump.
 */
export function buildReference(
	workKey: string,
	systemKey: string,
	locator: string,
	profile: Pick<
		CitationProfile,
		'status' | 'created' | 'modified' | 'exceptions'
	>,
	targets: ResolverTargetEntry[],
): CanonicalReference {
	const exception: { status: Status; superseded_by?: string } | undefined =
		Object.hasOwn(profile.exceptions, locator)
			? profile.exceptions[locator]
			: undefined;
	return {
		id: refIri(workKey, systemKey, locator),
		type: 'CanonicalReference',
		work_key: workKey,
		citation_system_key: systemKey,
		locator,
		resolver_targets: targets,
		status: exception?.status ?? profile.status,
		created: profile.created,
		modified: profile.modified,
		...(exception?.superseded_by !== undefined
			? { superseded_by: exception.superseded_by }
			: {}),
	};
}
