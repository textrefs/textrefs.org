import type { APIRoute, GetStaticPaths } from 'astro';
import { keyOf, loadReferences } from '../../../lib/registry.ts';
import { referenceJson } from '../../../lib/reference-extras.ts';

// `astro dev` only. A static build cannot name this file, so
// `src/integrations/reference-json.ts` writes it.
export const getStaticPaths: GetStaticPaths = () =>
	import.meta.env.DEV
		? loadReferences().map((ref) => ({
				params: { key: keyOf(ref.id) },
				props: { ref },
			}))
		: [];

export const GET: APIRoute = ({ props }) =>
	new Response(referenceJson(props.ref), {
		headers: { 'Content-Type': 'application/ld+json; charset=utf-8' },
	});
