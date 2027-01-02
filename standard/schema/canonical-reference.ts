import { z } from 'zod';
import { AdminMetadata, FlatKey, Iri, IsoDate, LanguageTag } from './common.js';
import { isCanonicalLocator, refIri } from '../iri.js';

export const ResolverTargetEntry = z.object({
	url: Iri,
	language: LanguageTag.optional(),
	edition: z.string().optional(),
	provider: z.string().optional(),
	access: z.enum(['open', 'paywalled', 'restricted', 'unknown']),
	license: z.string().optional(),
	license_url: Iri.nullable().optional(),
	last_checked: IsoDate.optional(),
});

export type ResolverTargetEntry = z.infer<typeof ResolverTargetEntry>;

export const CanonicalReferenceBase = AdminMetadata.extend({
	id: z
		.string()
		.regex(
			/^https:\/\/textrefs\.org\/id\/ref\/[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*:(?!.*\.(?:json)?$)[A-Za-z0-9][A-Za-z0-9._:-]*$/,
		),
	type: z.literal('CanonicalReference'),
	work_key: FlatKey,
	citation_system_key: FlatKey,
	locator: z
		.string()
		.refine(isCanonicalLocator, 'non-canonical locator spelling (ADR-0008)'),
	resolver_targets: z.array(ResolverTargetEntry).default([]),
});

export const CanonicalReference = CanonicalReferenceBase.superRefine(
	(r, ctx) => {
		if (r.id !== refIri(r.work_key, r.citation_system_key, r.locator)) {
			ctx.addIssue({
				code: 'custom',
				message:
					'id MUST be https://textrefs.org/id/ref/{work_key}:{citation_system_key}:{locator}',
				path: ['id'],
			});
		}
	},
);

export type CanonicalReference = z.infer<typeof CanonicalReference>;
