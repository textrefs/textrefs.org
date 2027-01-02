// How a TextRefs IRI is spelled, in one place.
//
// The four record types put their key after a fixed prefix, and
// that prefix was written out at ten call sites across `scripts/compile.ts`,
// `scripts/validate-data.ts` and `src/lib/find.ts` before this module existed.
// A prefix is not interesting enough to get wrong twice.
//
// This module MUST stay dependency-free. `src/lib/find.ts` ships to the browser
// inside the `/find/` bundle, so anything imported here travels with it; that
// is the same rule its own header states about `standard/schema/`, which pulls
// in Zod. Nothing below imports anything.
//
// The canonical form is fixed by the specification and by the `id` regexes in
// `standard/schema/`. Those regexes stay written out: a pattern is checked
// against a string, and deriving one from the other would make each half prove
// the other rather than prove the spelling.

export const BASE = 'https://textrefs.org';

/** `https://textrefs.org/id/work/{key}` */
export function workIri(key: string): string {
	return `${BASE}/id/work/${key}`;
}

/** `https://textrefs.org/id/system/{key}` */
export function systemIri(key: string): string {
	return `${BASE}/id/system/${key}`;
}

/**
 * What a locator may be spelled with inside an identifier (ADR-0008): ASCII,
 * with no path separator, and with no ending that the `.json` sibling URL could
 * confuse. The locator pattern of the citation system applies as well.
 */
export function isCanonicalLocator(locator: string): boolean {
	return /^(?!.*\.(?:json)?$)[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(locator);
}

/** `{work_key}:{citation_system_key}:{locator}`, the identity of a reference. */
export function refKey(work: string, system: string, locator: string): string {
	return `${work}:${system}:${locator}`;
}

/** `https://textrefs.org/id/ref/{work_key}:{citation_system_key}:{locator}` */
export function refIri(work: string, system: string, locator: string): string {
	return `${BASE}/id/ref/${refKey(work, system, locator)}`;
}

/**
 * The inverse of `refKey`, or `null` for a malformed key. The first two colons
 * separate the parts, so a locator keeps its own colons: `2:255`.
 */
export function parseRefKey(
	key: string,
): { work: string; system: string; locator: string } | null {
	const m = /^([a-z0-9][a-z0-9._-]*):([a-z0-9][a-z0-9._-]*):(.+)$/.exec(key);
	if (!m || !isCanonicalLocator(m[3])) return null;
	return { work: m[1], system: m[2], locator: m[3] };
}

/** The inverse of `refIri`, or `null` for anything else. */
export function parseRefIri(iri: string): ReturnType<typeof parseRefKey> {
	const prefix = `${BASE}/id/ref/`;
	return iri.startsWith(prefix) ? parseRefKey(iri.slice(prefix.length)) : null;
}

/** `https://textrefs.org/id/mapping/{uuid}` */
export function mappingIri(uuid: string): string {
	return `${BASE}/id/mapping/${uuid}`;
}

/**
 * The site path a record IRI is served at, or the IRI itself when it names no
 * record — `https://textrefs.org/id/mapping/{uuid}` → `/id/mapping/{uuid}/`.
 *
 * The inverse of the four builders above, so it lives with them. It also has to
 * live outside `src/lib/`: `scripts/compile.ts` writes the `/cite/` redirects
 * and needs the target path, while `src/lib/registry.ts` imports the compiler.
 */
export function iriToLocal(iri: string): string {
	const m = iri.match(
		/^https:\/\/textrefs\.org\/id\/(work|system|ref|mapping)\/(.+)$/,
	);
	if (m) return `/id/${m[1]}/${m[2]}/`;
	return iri;
}
