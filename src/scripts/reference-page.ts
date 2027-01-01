// Adds the citation, the COinS span and the aliases to a reference page. All
// three follow from the JSON-LD sibling and the Work record, so the static page
// does not repeat them. Without JavaScript the page still states the identity
// of the reference and links its resolver targets.
import type { Work, CanonicalReference } from '../../standard/schema/index.js';
import { formatChicago, toCOinS, toCSL } from '../lib/citation.ts';
import { referenceAliases } from '../lib/reference-extras.ts';

async function load<T>(url: string): Promise<T> {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
	return (await response.json()) as T;
}

function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	props: Partial<HTMLElementTagNameMap[K]> = {},
	...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
	const node = Object.assign(document.createElement(tag), props);
	node.append(...children);
	return node;
}

async function addExtras(slot: HTMLElement): Promise<void> {
	const json = document.querySelector<HTMLLinkElement>(
		'link[rel="alternate"]',
	)!;
	const ref = await load<CanonicalReference>(json.href);
	const work = await load<Work>(`/id/work/${ref.work_key}.json`);

	// Set only when the work is cited under more than one system, where a bare
	// locator is ambiguous (ADR-0005).
	const section = slot.dataset.system;
	const csl = toCSL(
		work,
		ref,
		section ? { preferred_label: section } : undefined,
	);
	// `formatChicago` marks the title as `*title*`.
	const citation = formatChicago(csl, { includeSection: Boolean(section) })
		.split(/\*([^*]+)\*/)
		.map((part, i) => (i % 2 ? el('em', {}, part) : part));

	slot.append(
		el('h2', {}, 'Cite this reference'),
		el('blockquote', { className: 'cite-text' }, ...citation),
		el('span', { className: 'Z3988', hidden: true, title: toCOinS(csl) }),
		el('h2', {}, 'Aliases'),
		el(
			'ul',
			{ className: 'reg-list' },
			...referenceAliases(ref, work).map((alias) => {
				const { href } = new URL(`/cite/${alias}/`, ref.id);
				return el(
					'li',
					{},
					el('a', { href }, el('code', { className: 'reg-iri' }, href)),
				);
			}),
		),
	);
	// Zotero reads a page once, at load. This event asks it to read again.
	document.dispatchEvent(new Event('ZoteroItemUpdated', { bubbles: true }));
}

const slot = document.getElementById('extras');
if (slot) {
	addExtras(slot).catch((error: unknown) => {
		console.error(error);
		slot.append(
			el('p', { className: 'reg-empty' }, 'The citation could not be loaded.'),
		);
	});
}
