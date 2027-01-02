# Changelog

All notable changes to this project are documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Misc

- Update dependencies before v0.1.0

## [0.1.0] - 2027-01-02

### Added

- Replace target_kind with dcterms:conformsTo (#6)
- Seed CanonicalReference UUIDs from the semantic identity tuple (ADR-0002) (#21)
- Draft lifecycle with retractable pre-promotion identity (ADR-0003) (#23)
- Require explicit canonical ASCII digit and case forms in profiles (#24)
- Flag draft records and exclude them from search indexing (#26)
- Upgrade to Astro 7 / Starlight 0.41, all dependencies to latest (#29)
- Minimal static templates for reference pages (#30)
- Collapse record lifecycle to draft → active (ADR-0004) (#62)
- Preferred citation system and qualified /cite/ aliases (ADR-0005) (#63)
- Replace SKOS mapping relations with alternateOf and isReferencedBy (ADR-0006) (#67)
- Map locator variables into a provider's own vocabulary (#71) (#72)
- Add works and systems collection endpoints (#83) (#87)
- Resolve a reference by work and locator without its UUID (#84) (#88)
- Name works by abbreviation and translated title (#85) (#89)
- Resolve a familiar citation to a canonical reference (#90)
- Add the /dump/ index and robots.txt (#116, #114) (#119)
- Publish the generated JSON Schema at /schemas/v1/ (#115) (#118)
- Publish the TextRefs ontology (#127)
- Let a citation system declare its locator separator (#170)

### CI

- Bump actions/setup-node to v7 (#32) (#77)
- Point Dependabot version updates at staging (#78)

### Changed

- Remove duplication, guard duplicate keys, freeze identifiers (#153)

### Documentation

- Revise get-started prose and document staging deploy flow
- Sync statutes board size and review tracks with dossier
- Tighten dereferenceable-location guidance to should (#7)
- Self-contained §13 example with @context (#8)
- Add ORCID for Luz Christopher Seiberth (#19)
- Resolve the consistency audit before v0.1.0 (#79) (#80)
- Refresh the ADR follow-up checklists before the v0.1.0 tag (#110)
- Finalise the founding documents and limit Board members to expense reimbursement (#123) (#124)
- State the tombstone projection rule correctly (#140)
- Announce the founding of the association (#142)
- Require stable URLs, not static URLs (#174)

### Fixed

- Repair URL extraction in link-check workflow
- Mark docs/404.mdx as draft to drop catch-all route conflict
- Repair link-check workflow + bump deps to zod 4 (#5)
- Erratum batch and spec-consistency fixes (#10, #11, #12, #14) (#25)
- Resolve normative contradictions before the v0.1.0 tag (#44)
- Add explicit whitespace between inline elements (#53) (#54)
- List works instead of references on CitationSystem pages (#55) (#56)
- Release hardening before v0.1.0 (#46, #47, #49, #50) (#75)
- Stop projecting retired mapping assertions onto Work (#45) (#86)
- Pre-release cleanup — link check, deprecated tombstones, orphan (#3, #99, #48) (#101)
- Publish the contract and correct the 404 declaration (#113, #112) (#117)
- Address PR #4 review findings before v0.1.0 (#120) (#121)
- Suppress the draft banner on the 404 page (#111) (#126)
- Let a whole-query label beat a split match in /find/ (#138)
- Keep redirects and untranslated fallbacks out of the sitemap (#136)
- Publish license_url as dcterms:rights, not dcterms:license (#137)
- Render the resolver-target licence and rights correctly (#143)
- Reject tombstoned preferred citation systems (#150)
- Mark draft records in search instead of hiding them (#151)
- Show tombstone notices in finder results and single-source the banner copy (#152)

### Misc

- Add textrefs/.github as submodule at github-profile/
- Bump astro 6.4.4 and migrate to zod 4
- Bump submodule with second resolvers on single-resolver works
- Bump submodule to registry main (36cae56)
- Bump submodule to registry main (40af385)
- Astro 6.4.8, dompurify 3.4.11, actions/checkout v7
- Bump submodule to registry main (c0a3275, ORCID docs)
- Astro 7.1 + dependency refresh (#39) (#43)
- Bump registry pin to the ADR-0006 reclassification
- Bump registry pin to the resolver review
- Refresh all dependencies before v0.1.0 (#73)
- Bump the registry pointer to 455bb27f (#95)
- Bump the registry pointer to 7d109195 (#96)
- Update dependencies before v0.1.0 (#102)
- Track CLAUDE.md and document the GitHub workflow (#141)
- Bump the registry to the Qurʾān, Hamlet and the Digest (#171)
- Bump the registry to the 37 remaining Shakespeare plays (#173)
- Bump the registry to the Institutes, the Codex and Gaius (#175)

### Performance

- Compile the registry once per build, not twice (#139)
- Write the /cite/ redirects from the compiler (#154)
- Shrink reference pages and gzip the two large dumps (#172)
