import type { APIRoute } from 'astro';
import { buildRegistryJsonSchema } from '../../../../standard/schema/json-schema.ts';

// `specification.md` §14 names this URL. The document is generated from the
// canonical Zod schemas on every build, so it cannot drift from the records
// the registry serves. During 0.x a minor release may change the document in
// place (ADR-0008). From 1.0.0 a breaking change takes a new path.
const body = JSON.stringify(buildRegistryJsonSchema(), null, 2) + '\n';

export const GET: APIRoute = () =>
	new Response(body, {
		headers: { 'Content-Type': 'application/schema+json; charset=utf-8' },
	});
