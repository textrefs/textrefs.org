// JSON-LD bodies: one reference, and the registry-wide collections served under `/reg/` (works and citation
// systems). The sort order here is shared with the HTML registry browser
// (`src/pages/reg/index.astro`), so the two views cannot drift apart.
import type { CanonicalReference } from '../../standard/schema/index.js';

export const JSONLD_CONTEXT = 'https://textrefs.org/contexts/v1.jsonld';

/** The body of `/id/ref/{key}.json`. */
export function referenceJson(ref: CanonicalReference): string {
	return JSON.stringify({ '@context': JSONLD_CONTEXT, ...ref });
}

export function byKey(a: { key: string }, b: { key: string }): number {
	return a.key.localeCompare(b.key);
}

export function collectionBody<T extends { key: string }>(
	records: readonly T[],
) {
	return { '@context': JSONLD_CONTEXT, '@graph': [...records].sort(byKey) };
}
