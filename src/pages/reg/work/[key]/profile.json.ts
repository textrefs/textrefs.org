import type { APIRoute, GetStaticPaths } from 'astro';
import { loadProfiles } from '../../../../lib/registry.ts';

// The citation profiles of one work (ADR-0009). Plain JSON, not JSON-LD: the
// document carries no `@context`, and the references it describes are the
// records.
export const getStaticPaths: GetStaticPaths = () =>
	loadProfiles().map((doc) => ({
		params: { key: doc.work_key },
		props: { doc },
	}));

export const GET: APIRoute = ({ props }) =>
	new Response(JSON.stringify(props.doc), {
		headers: { 'Content-Type': 'application/json; charset=utf-8' },
	});
