# TextRefs v0.2.0: derive references from citation profiles

Release v0.1.0 (PR #4) keeps UUIDs. Release v0.2.0 introduces readable identifiers and serves individual references on request. Cloudflare Workers is the approved hosting target. The reference model must also work on Node.

## Context and scaling

The measured build occupies 961 MB of the 1 GB GitHub Pages allowance. The estimate leaves space for about 10,000 more references. Faust adds 12,111 references and must wait for package 3.

| Baseline measurement                                 | Value                                      |
| ---------------------------------------------------- | ------------------------------------------ |
| References, works and citation systems               | 242,283 references, 66 works, 19 systems   |
| Four files per reference                             | 861 of 961 MB and 969,132 of 970,333 files |
| Source registry as JSON                              | 498 KB (97 KB with gzip)                   |
| References with extra resolvers or individual status | 0                                          |
| Active records                                       | 0                                          |

Package 3 removes the four static files per reference. Other costs still depend on the number of references.

| Output or operation       | What determines its size or cost                                                                               |
| ------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Public profiles           | One file per work. Each file grows with its systems, runs, single locators and exceptions.                     |
| Reference lists           | Each work needs one page per 1,000 references, rounded up, with at least one page. Each reference adds a link. |
| Validation and full dumps | The compiler visits every reference. The dump contains one record per reference.                               |
| Individual lookup         | The server checks indexed rules for one work and system. It builds at most one reference.                      |

## Release order

- Wait until package 5 passes before promoting any record to `active`. Draft identifiers have no persistence guarantee.
- Include “Reference identifiers will change in v0.2.0.” in the v0.1.0 release notes.
- Preserve the v0.1.0 dump as the permanent lookup table from UUIDs to work, system and locator.
- Apply the approved key changes from ADR-0008 to those tuples before you construct the new identifiers.

## Decision 1. Reference identifiers

The canonical identifier contains one flat segment, `{work_key}:{citation_system_key}:{locator}`.

`https://textrefs.org/id/ref/plato.republic:stephanus:514a`

Split the segment at the first two colons. Work and system keys cannot contain colons. The locator can contain additional colons, as in `2:255`. Treat each key as opaque.

| Property                            | UUIDv5                        | Readable key                                |
| ----------------------------------- | ----------------------------- | ------------------------------------------- |
| Uniqueness in the baseline          | Unique                        | 242,283 distinct keys                       |
| Offline construction                | UUIDv5 library and seed rules | Join three strings                          |
| Recovery of the tuple               | Lookup table                  | Split at two colons, zero baseline failures |
| Passage visible to readers          | No                            | Yes                                         |
| Identity survives a work key change | No                            | No                                          |
| Length in characters                | 36                            | Median 53, maximum 71 before key review     |

Random or sequential identifiers survive key changes but need a stored assignment for each reference.

### Canonical spelling and routes

- Apply `^[A-Za-z0-9][A-Za-z0-9._:-]*$` to locators. Reject a final `.` or `.json`. All baseline locators pass.
- Require the citation system's locator pattern as well. Reject noncanonical input without silent corrections.
- Serve HTML at the canonical IRI or redirect it to its trailing-slash HTML page. Serve JSON-LD at the sibling `.json` URL.
- Redirect encoded colons (`%3A` or `%3a`) to literal colons on valid reference URLs. Preserve the representation and all locator colons.
- Keep `/cite/{work}/{locator}` for the preferred system only. Return `302` with `Cache-Control: no-store` because the preferred system can change.
- Return `404` if the preferred system lacks the locator. Never select a fallback system for a bare alias.
- Return `404` for old UUID reference URLs and qualified `/cite/{work}/{system}/{locator}` links from v0.2.0 onward.
- Keep UUIDs for the 130 `MappingAssertion` records. Their targets use full IRIs.

### Review of the 19 system keys

Name each numbering tradition explicitly. For example, `shakespeare-act-scene-line` describes a grammar that several editions can share. The proposed key gives `shakespeare.hamlet:folger:3.1.64`.

Review `integer-section` and the shared system for the Tanakh and New Testament. Distinguish Masoretic verse counts from future Septuagint or Vulgate numbering.

Record the old and new keys in ADR-0008. Include the work key in each mapping so a shared system can split. Obtain maintainer approval for the final list.

## Decision 2. Citation profiles

Publish one JSON document at `/reg/work/{key}/profile.json` for each work. Its `profiles` object contains one profile per declared citation system, including fallback systems. The work key and system key identify a profile together.

The example uses a synthetic work and a short run to show a withdrawal. It does not describe registry data.

```json
{
  "work_key": "example.work",
  "preferred_citation_system_key": "bekker",
  "profiles": {
    "bekker": {
      "status": "active",
      "created": "2026-05-31",
      "modified": "2026-08-25",
      "runs": [{ "prefix": "1139a", "from": 1, "to": 3 }],
      "locators": ["1139b1"],
      "exceptions": {
        "1139a2": {
          "status": "withdrawn",
          "superseded_by": "https://textrefs.org/id/ref/example.work:bekker:1139b1"
        }
      }
    }
  }
}
```

### Membership and lifecycle

- Require the document and profile fields in the example. Allow empty arrays and an empty exceptions object.
- Match the work key to the URL and the preferred key to the Work record. Require a profile for the preferred system.
- Use the standard lifecycle values and ISO dates. Each exception requires a status and permits an optional `superseded_by` IRI.
- A run appends each integer from `from` through `to` to the literal prefix. Use integers from 0 through 9,007,199,254,740,991 with `from <= to`. Use decimal digits without leading zeros. The prefix can be empty.
- Store other points as exact strings in `locators`. Membership is the union of all runs and single locators. Count each point once.
- Validate every point against both locator rules. Reject duplicate exception keys and exceptions outside the membership set.
- Inherit the profile dates and status. An exception overrides only the status and supplies any successor. Apply specification §§11–12 to the resulting record.
- Keep deprecated, withdrawn and blocked points registered. Serve their status and successor information at the original URLs. Recommend only active points.

In the example, `1139a2` still resolves. The profile contains four distinct points. It excludes `1139a4`. Runs describe single points and do not introduce passage ranges such as 327a–328b.

Keep resolver templates and variables internal. Reference records and dumps contain the final URLs. Preserve the existing JSON-LD fields apart from the identifier and approved system key changes.

### Direct lookup

Index single locators and exceptions by exact string. Group runs by prefix. Merge overlapping intervals for each prefix in the internal index. Sort each group by its lower bound.

Check each possible split before a canonical decimal suffix. A prefix can end in a digit. Use binary search within each matching group. Never expand a work on request. Build resolver targets only after a successful membership check.

## Work packages

Run `npm run verify` for each package. Start the documentation work from a fresh `upstream/staging`. PR #175 already merged `work/bump-roman-law`. Follow the repository branch rules for CI and release work.

Wait for PR #4 to merge and the v0.1.0 tag before merging changes into `staging`. Obtain approval before opening each pull request.

### 0. Project plan

- Prepare a v0.2.0 milestone and one tracking issue with these packages, following #68. These can precede the tag.
- Add v0.2.0 to `ROADMAP.md` and its mirror at `src/content/docs/community/roadmap.md` after the tag.

### 1. Architecture decision records

Write three records in `decisions/`.

- **ADR-0008** supersedes ADR-0002 and amends the alias rules in ADR-0005. Specify canonical spelling, strict rejection, ASCII locators, tuple parsing and the key migration.
- **ADR-0009** defines citation profiles and the derivation of individual references.
- **ADR-0010** describes request handling on Cloudflare Workers and the Node alternative.

### 2. Standard, schema and compiler

Keep the pages static during this package.

- Set `package.json` to `0.2.0` and the specification to `0.2.0-draft`. Document minor increments for breaking changes during 0.x in `versioning.md`. Mark breaking commits with `!` and a `BREAKING CHANGE:` footer.
- Extract pure functions from `scripts/compile.ts` into `standard/resolve.ts`. Include range expansion, locator validation, variable derivation, resolver substitution, resolver entries and record construction. Keep file access and Zod outside this module. Share lookup logic across the compiler, routes and `/find/`.
- Add `refIri(work, system, locator)` and its inverse to `standard/iri.ts`.
- Update `standard/schema/canonical-reference.ts` and add `standard/schema/citation-profile.ts`. Update the JSON-LD context, generated JSON Schema and `api/openapi.yaml`.
- Rename the reference routes from `[uuid]*` to `[key]*`. Update `find.ts`, `/find/`, `reference-page.ts`, `reference-extras.ts` and `cite-dev.ts` together.
- Replace `/reg/work/{key}/aliases.json` with the profile document for #91. Remove `src/lib/alias-index.ts` after migrating its consumers and tests. Remove `/dump/aliases.json.gz`. The external identifiers remain in `mappings.jsonl`.
- Update specification §§5, 8, 11 and 14. Update `identifier-syntax.md`, `versioning.md`, `system-profiles.md`, `url-layout.md`, `how-it-works.md`, `authoring.md` and both roadmaps.
- Request approval to close #42 because the reference UUID generator becomes obsolete.

#### System key migration

Registry CI uses the parent repository's `staging` validator. A change to either side alone can invalidate the frozen examples.

1. Prepare frozen examples for the current pin and the approved migration in `scripts/validate-data.ts`. Keep the mapping UUID checks.
2. Validate both complete datasets against their respective expectations. Reject partial migrations and unapproved changes. Check reference construction and parsing in both cases.
3. Merge the compatible validator into `staging` before the registry change.
4. Update `data/systems/*.yaml` and all affected `citation_system` fields in the registry pull request.
5. After registry CI passes and the change merges, update the parent repository's submodule pin.
6. Remove support for the old dataset from the validator in the same pin update. Retain the migration table for historical lookup.

### 3. Hosting

#### Feasibility test

Before implementation, test colon handling, `.json` routing and Starlight compatibility. Measure cold and warm requests for HTML, JSON-LD, aliases and invalid locators. Include the Digest and a work with long runs.

Record CPU time, peak memory and end-to-end latency separately. Report the median, 95th percentile and maximum for each request class. Use 10 ms CPU per request as the initial free-plan budget. Check the current plan limits and cache accounting before the test. Record memory and latency thresholds in ADR-0010 before the test. Require all request classes to meet the agreed budgets before deployment.

#### Implementation and deployment

1. Update Astro to 7.5 or later. Add `@astrojs/cloudflare`.
2. Set `prerender = false` on `src/pages/id/ref/[key]*`. Keep the reference template and `RecordPage.astro`. Add the on-request `/cite/` route.
3. Generate an internal registry with indexed profiles and resolver templates. Keep YAML processing in the compiler.
4. Apply the route rules from decision 1. Return `application/ld+json` for JSON-LD. Define cache headers for records and errors.
5. Delete `writeCiteRedirects`, `citeRedirectHtml` and `src/integrations/cite-dev.ts`. Update `sitemap.ts`. Keep other pages static.
6. Replace `pages.yml` with the Cloudflare workflow. Keep the previous GitHub Pages deployment available for rollback.
7. After deployment approval, test the preview address. Obtain approval before the DNS change. Confirm the new site before retiring the rollback option.

The maintainer chooses the association or personal account and creates the API token. The maintainer also replaces the `github-pages` deployment requirement in the `main` ruleset.

Planning assumptions for the free plan include 20,000 static files, 25 MiB per file and 100,000 daily on-request calls. Exhaustion can interrupt reference access until midnight UTC. Review the paid plan before traffic reaches the daily limit. The current `references.jsonl.gz` occupies about 13 MB. Move its distribution to GitHub Releases before it reaches 25 MiB.

### 4. Registry authoring

Update `scripts/source-schema.ts` on `staging` first. Then change the registry sources. Update the submodule pin last.

- Replace `book_line`, `book_chapter` and `chapter_verse` with a common range form that supports a prefix. One run can represent `PRO.1` through `PRO.36`. This saves about 230 lines for Henry V.
- Add `exclude` for missing points. Split runs around exclusions before publication.
- Support individual line counts for Bekker columns.
- Share providers in `data/providers/`. The Folger block appears in 38 works and Nietzsche Source in eight.
- Give explicit entries precedence over generated entries in `emitBlockReferences`. Preserve their `extra_resolvers` when a run covers the same point.
- Keep source lists such as the 24,215 Digest locators. They compress well.

### 5. Before the first promotion

Schedule this package after v0.2.0 at the earliest.

- Check suspected errors against the edition before changing the data. The Republic includes `621e` although its source ends at `621d`. Review at least 85 suspected points between books, including pages 355–356. Check sections after each book's final section.
- Check page 1171 of the Nicomachean Ethics and the uniform count of 30 lines per column. The build omits `1139a35` and includes `1181b30`.
- Support individual status and successor exceptions in YAML. Verify that a withdrawal preserves the original identifier.
- Reopen #103 for a persistence check across releases. Compare every previously promoted identifier with the new registry, including deprecated, withdrawn and blocked records. Fail CI on disappearance, identity change or reversion to draft. Test promotion, retirement and attempted deletion across successive releases.

## Scope limits

This plan excludes databases, hash fragments, a 404-page application, lookup shards and passage-level mapping templates. The registry has no passage-level mappings. Review splitting the internal registry by work when it exceeds about 5 MB.

## Verification

1. After package 2, compare all 242,283 records with the v0.1.0 `references.jsonl.gz`. Allow only identifier changes and approved system key changes.
2. Expand the public profiles offline. Compare exact locator sets per work and system after key migration. Check direct lookup against each expanded set.
3. Run the same comparison over HTTP in the local Workers runtime. Check HTML identity, resolver links and JSON-LD for every reference.
4. Preserve the multi-system fixture in `src/lib/find.test.ts`. Require two distinct identities for locator `1`. Show both in `/find/`, with the preferred system first. Switch the preference and verify the uncached bare redirect changes target.
5. Test unknown works, unknown systems, malformed keys, retired URL forms and missing points. Require `404` for both invalid `999z` and valid but absent `999a` under `plato.republic:stephanus`. Check encoded colons in HTML and JSON-LD URLs.
6. Test run boundaries, numeric prefixes, overlapping runs, exclusions, explicit resolver overrides and status exceptions. Verify that retired points still resolve.
7. Run `npm run verify` and `npm run validate:data`. Check the baseline target of about 1,200 static files and about 100 MB or less.
8. Check a reference page without JavaScript, a Zotero save, `/find/` and a bare `/cite/` link manually.
9. Add Faust in a scale test. Expect about 20 additional static files for 12,111 references. Measure the change in list and dump sizes separately.
10. Build the same source with `@astrojs/node`. Repeat the HTTP contract tests.
