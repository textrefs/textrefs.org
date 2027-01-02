// What belongs to a reference page beside its HTML: the JSON-LD sibling, and the
// short link that `src/scripts/reference-page.ts` adds in the browser.
import type { CanonicalReference } from '../../standard/schema/index.js';
import { JSONLD_CONTEXT } from './collection.js';

/** The body of `/id/ref/{key}.json`. */
export function referenceJson(ref: CanonicalReference): string {
	return JSON.stringify({ '@context': JSONLD_CONTEXT, ...ref });
}

/**
 * The `/cite/` path of a reference, or `null` when it has none (ADR-0005, as
 * amended by ADR-0008): only the work's preferred citation system has one.
 * `writeCiteRedirects` in `scripts/compile.ts` applies the same rule.
 */
export function citeAlias(
	ref: { work_key: string; citation_system_key: string; locator: string },
	work: { preferred_citation_system_key: string },
): string | null {
	return ref.citation_system_key === work.preferred_citation_system_key
		? `${ref.work_key}/${ref.locator}`
		: null;
}
