// `/cite/` in `astro dev`.
//
// The redirect pages are output, not routes: `scripts/compile.ts` writes them
// after `astro build`, which keeps them out of Astro's render pipeline and out
// of Pagefind's scan. `astro dev` runs neither, so without this integration
// every short link on a reference page would 404 in development.
//
// The page body comes from `citeRedirectHtml`, the same function the compiler
// writes with, so the dev server and the published site cannot disagree.
import type { AstroIntegration } from 'astro';
import { citeRedirectHtml } from '../../scripts/compile.js';
import { iriToLocal, refIri } from '../../standard/iri.js';
import { isDraft } from '../lib/record-status.js';
import { loadReferences, loadWorks } from '../lib/registry.js';

export default function citeDev(): AstroIntegration {
	return {
		name: 'textrefs:cite-dev',
		hooks: {
			'astro:server:setup': ({ server }) => {
				server.middlewares.use((req, res, next) => {
					const path = (req.url ?? '/').split('?')[0];
					const m = /^\/cite\/([^/]+)\/([^/]+)\/?$/.exec(path);
					if (!m) return next();

					const work = loadWorks().find((w) => w.key === m[1]);
					if (!work) return next();
					// A browser may send the colon of `2:255` encoded.
					const locator = m[2].replace(/%3a/gi, ':');
					const id = refIri(
						work.key,
						work.preferred_citation_system_key,
						locator,
					);
					const ref = loadReferences().find((r) => r.id === id);
					// Unknown alias: hand it back to Astro so the 404 looks like every
					// other one.
					if (!ref) return next();

					res.setHeader('Content-Type', 'text/html; charset=utf-8');
					res.end(citeRedirectHtml(iriToLocal(ref.id), isDraft(ref.status)));
				});
			},
		},
	};
}
