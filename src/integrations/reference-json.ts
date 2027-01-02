// `/id/ref/{key}.json` in the static build.
//
// Astro resolves the file name of an endpoint as a URL, so it reads the first
// part of `plato.republic:stephanus:514a.json` as a URL scheme and writes no
// file. This hook writes the files instead. `src/pages/id/ref/[key].json.ts`
// serves the same body in `astro dev`. Remove this integration when the route
// runs on request (ADR-0010).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import type { CanonicalReference } from '../../standard/schema/index.js';
import { referenceJson } from '../lib/reference-extras.js';
import { keyOf, loadReferences } from '../lib/registry.js';

export function writeReferenceJson(
	references: readonly CanonicalReference[],
	outDir: string,
): void {
	const dir = join(outDir, 'id', 'ref');
	mkdirSync(dir, { recursive: true });
	for (const ref of references) {
		writeFileSync(join(dir, `${keyOf(ref.id)}.json`), referenceJson(ref));
	}
}

export default function referenceJsonFiles(): AstroIntegration {
	return {
		name: 'textrefs:reference-json',
		hooks: {
			'astro:build:done': ({ dir }) =>
				writeReferenceJson(loadReferences(), fileURLToPath(dir)),
		},
	};
}
