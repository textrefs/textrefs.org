import { z } from 'zod';
import { FlatKey, Iri, IsoDate, Status } from './common.js';
import { isCanonicalLocator } from '../iri.js';
import { hasLocator, indexProfile } from '../resolve.js';

// A citation profile is the membership rule of one work under one citation
// system (ADR-0009). It is plain JSON, not a registry record: the references it
// describes are the records.

/** Appends each integer from `from` through `to` to the literal `prefix`. */
export const LocatorRun = z.object({
	prefix: z.string(),
	from: z.int().min(0),
	to: z.int().min(0),
});

export const ProfileException = z.object({
	status: Status,
	superseded_by: Iri.optional(),
});

export const CitationProfile = z.object({
	status: Status,
	created: IsoDate,
	modified: IsoDate,
	runs: z.array(LocatorRun),
	locators: z.array(z.string().min(1)),
	exceptions: z.record(z.string(), ProfileException),
});

export type CitationProfile = z.infer<typeof CitationProfile>;

/** The body of `/reg/work/{key}/profile.json`. */
export const WorkProfilesBase = z.object({
	work_key: FlatKey,
	preferred_citation_system_key: FlatKey,
	profiles: z.record(FlatKey, CitationProfile),
});

export const WorkProfiles = WorkProfilesBase.superRefine((doc, ctx) => {
	const issue = (message: string, path: PropertyKey[]) =>
		ctx.addIssue({ code: 'custom', message, path });

	if (!Object.hasOwn(doc.profiles, doc.preferred_citation_system_key)) {
		issue('the preferred citation system MUST have a profile', ['profiles']);
	}
	for (const [key, profile] of Object.entries(doc.profiles)) {
		const at = ['profiles', key];
		profile.runs.forEach((run, i) => {
			if (run.from > run.to)
				issue('from MUST NOT exceed to', [...at, 'runs', i]);
			if (!isCanonicalLocator(`${run.prefix}${run.from}`))
				issue('the run yields a non-canonical locator', [...at, 'runs', i]);
		});
		profile.locators.forEach((locator, i) => {
			if (!isCanonicalLocator(locator))
				issue('non-canonical locator', [...at, 'locators', i]);
		});
		const index = indexProfile(profile);
		for (const locator of Object.keys(profile.exceptions)) {
			if (!hasLocator(index, locator))
				issue(`exception "${locator}" is not a registered locator`, [
					...at,
					'exceptions',
				]);
		}
	}
});

export type WorkProfiles = z.infer<typeof WorkProfiles>;
