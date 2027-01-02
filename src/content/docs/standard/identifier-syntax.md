---
title: Identifier syntax
description: How TextRefs identifiers are built, split, and spelled.
maturity: working-draft
sidebar:
  order: 3
---

The identifier of a canonical reference is readable. It joins the work key, the citation system key and the locator with colons:

```text
https://textrefs.org/id/ref/{work_key}:{citation_system_key}:{locator}
```

For example, Plato, _Republic_ 514a in Stephanus pagination is:

```text
https://textrefs.org/id/ref/plato.republic:stephanus:514a
```

Anyone who knows the three fields can build the identifier offline. The registry stays the authority on which locators exist: only a registered `CanonicalReference` makes an identifier valid (see [Specification §14](/standard/specification/#14-validation-requirements)). [ADR-0008](https://github.com/textrefs/textrefs.org/tree/main/decisions) gives the rationale.

## Build and split an identifier

- To build an identifier, join the three fields with single colons. Do not encode the colons.
- To split an identifier, cut it at the first two colons. A key cannot contain a colon, but a locator can: `quran:quran-sura-verse:2:255` has the locator `2:255`.
- Use the registry keys themselves. Labels, aliases and external identifiers are not part of an identifier.

## Flat key syntax

`work_key` and `citation_system_key` are flat, opaque registry keys. Treat the whole string as the identifier when you validate records and build TextRefs URIs.

Keys MUST match this regular expression:

```text
^[a-z0-9][a-z0-9._-]*$
```

Keys therefore MUST start with a lowercase letter or digit and contain only ASCII lowercase letters, ASCII digits, `.`, `_`, and `-`.

The canonical Work URI is `https://textrefs.org/id/work/{work_key}`. The canonical CitationSystem URI is `https://textrefs.org/id/system/{citation_system_key}`. In both cases the key occupies exactly one URI path segment.

## Locator spelling

A `locator` MUST match this regular expression, and it MUST NOT end in `.` or `.json`:

```text
^[A-Za-z0-9][A-Za-z0-9._:-]*$
```

- A `locator` MUST also match the `locator_regex` of its citation system.
- The `locator` on a `CanonicalReference` is the canonical spelling that the citation system defines. An implementation MUST reject any other spelling. It MUST NOT fold case, digits or punctuation into the canonical form.
- A tradition that writes its locators outside ASCII MUST define one ASCII spelling in its citation-system profile.
- A profile change that alters the canonical spelling of an accepted locator changes reference identity. It MUST be handled as a registry migration (pre-1.0), a breaking registry release, or a new `citation_system_key`. It MUST NOT be applied silently.

## MappingAssertion seed

`MappingAssertion` identifiers are deterministic UUID v5 ([RFC 9562](https://www.rfc-editor.org/rfc/rfc9562)), derived from the assertion's content so that recompiling the same source produces a byte-identical record.

The mapping namespace UUID is:

```text
f16bb214-4241-549d-ad41-7b011f02befb
```

This namespace is derived from `uuidv5(uuid.NAMESPACE_DNS, "textrefs.org/mapping")` and is frozen. (`NAMESPACE_DNS` is a frozen salt constant; the name input is opaque bytes, not a DNS label.)

The seed string is the following three-field sequence, encoded as UTF-8 and joined with single line feed characters and no trailing newline:

```text
subject
relation
target.identifier
```

`subject` MUST be the canonical Work IRI (`https://textrefs.org/id/work/{work_key}`). `relation` MUST be the literal string `alternateOf` or `isReferencedBy`. `target.identifier` MUST be used as supplied by the source record, after any IRI normalization the source profile already applies. `target.conforms_to` is informative and does NOT enter the seed.

The canonical URI is `https://textrefs.org/id/mapping/{uuid}`.

## Immutability

Once an identifier is published at status `active`, it is permanent. If a promoted record is found to be wrong, it MUST be marked `deprecated`, `withdrawn`, or `blocked`; the original URI MUST remain dereferenceable as a tombstone.

Records at status `draft` are exempt: they MAY be corrected or retracted without a tombstone, and a retracted draft IRI simply ceases to resolve (see [Specification §11](/standard/specification/#11-identifier-policy) and [Versioning](/standard/versioning/#draft-records-and-retraction)). A retracted tuple that is later proposed again gets the same identifier.

See [Specification §11](/standard/specification/#11-identifier-policy) for the normative identifier policy.
