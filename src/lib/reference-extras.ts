// The parts of a reference page that its JSON-LD sibling and its Work record
// already determine. The page is published once per reference, so it carries
// identity and resolver targets only, and `src/scripts/reference-page.ts` adds
// these in the browser.

/**
 * The `/cite/` alias paths of a reference, sorted (ADR-0005): a qualified one
 * always, and a bare one under the work's preferred citation system. The
 * compiler mints the same set; `reference-extras.test.ts` compares the two.
 */
export function referenceAliases(
	ref: { work_key: string; citation_system_key: string; locator: string },
	work: { preferred_citation_system_key: string },
): string[] {
	const aliases = [`${ref.work_key}/${ref.citation_system_key}/${ref.locator}`];
	if (ref.citation_system_key === work.preferred_citation_system_key) {
		aliases.push(`${ref.work_key}/${ref.locator}`);
	}
	return aliases.sort();
}
