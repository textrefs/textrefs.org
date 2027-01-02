# ADR-0008: Readable reference identifiers

- **Status:** Accepted
- **Date:** 2027-01-02
- **Deciders:** @maehr
- **Tags:** spec, data-model

## Context and problem statement

ADR-0002 made the identifier of a `CanonicalReference` a UUIDv5 of three fields: work key, citation system key and locator. A reader cannot see the passage in that identifier. A client needs a UUIDv5 library or a lookup table to build it. A server cannot recover the three fields from it, so it needs one stored entry for each of the 242,283 references.

All records are `draft`. No identifier carries a persistence promise yet, so a change is still cheap.

## Decision drivers

- A person can read and type the identifier.
- A client can build the identifier without a library.
- A server can split the identifier, and needs no table of references (ADR-0009).
- The system stays small and easy to explain.

## Considered options

1. **Keep UUIDv5.** The identifier stays opaque and needs a lookup table.
2. **Random or sequential identifiers.** They survive a key change, but each reference needs a stored assignment.
3. **Readable keys.** The identifier joins the three fields.

## Decision

We choose **Option 3**. The identifier is one flat path segment:

```text
https://textrefs.org/id/ref/{work_key}:{citation_system_key}:{locator}
https://textrefs.org/id/ref/plato.republic:stephanus:514a
```

### Spelling

- Split the segment at the first two colons. A key cannot contain a colon. A locator can, as in `quran:quran-sura-verse:2:255`.
- Treat each key as opaque.
- A locator matches `^[A-Za-z0-9][A-Za-z0-9._:-]*$`. It does not end in `.` or `.json`. All registered locators pass.
- A locator also matches the `locator_regex` of its citation system.
- Reject any other input. Never correct it silently.

### Aliases

This decision amends ADR-0005.

- All `/cite/` links end. The identifier is now readable, so a second address has no purpose.
- `preferred_citation_system_key` stays. It sets the default presentation and the order of results in `/find/`.
- The published alias tables end: `/dump/aliases.json.gz` and `/reg/work/{key}/aliases.json`. External identifiers stay in `/dump/mappings.jsonl`.

### Compatibility

- v0.2.0 is not compatible with v0.1.0. The old UUID URLs and all `/cite/` links return `404`.
- The v0.1.0 file `references.jsonl.gz` is the permanent table from each UUID to its work, system and locator.
- The JSON Schema at `/schemas/v1/` changes in place. During 0.x, a minor release can change it.
- `MappingAssertion` records keep their UUIDs.

### Citation system keys

The work key already gives the context. A system key only separates rival numberings of one work. Name the edition or the tradition where rivals exist. Use a short plain name elsewhere.

| Work                                                                   | Key in v0.1.0                | Key in v0.2.0 |
| ---------------------------------------------------------------------- | ---------------------------- | ------------- |
| all 38 `shakespeare.*` works                                           | `shakespeare-act-scene-line` | `folger`      |
| `tanakh`                                                               | `bible-book-chapter-verse`   | `masoretic`   |
| `new-testament`                                                        | `bible-book-chapter-verse`   | `nt-verse`    |
| all 8 `nietzsche.*` works, `wittgenstein.philosophical-investigations` | `integer-section`            | `section`     |

The other 16 keys do not change. The Tanakh data uses the Masoretic division: Joel has four chapters and Malachi has three. A later Septuagint or Vulgate numbering gets its own key.

Use this table to translate a v0.1.0 tuple before you build the new identifier.

## Consequences

### Positive

- The identifier shows the passage.
- Three strings and two colons replace the UUIDv5 rules.
- Each reference has one address. No link can change its target.
- One reference can be checked and built on request, without a stored list.

### Negative / trade-offs

- All reference identifiers change.
- A reader must name the citation system in each link. The `/cite/` links did not need it.
- The identifier is longer: the median is 53 characters, not 36.
- A change of a work key or a system key changes the identifier, as it did before.
- A locator outside ASCII needs a documented ASCII spelling in its citation system.

### Follow-up actions

- [x] Change the schema, the compiler, the routes, the finder and the documentation.
- [x] Accept the registry before and after the key migration in `scripts/validate-data.ts`. Reject a partial migration.
- [ ] Rename the system keys in `textrefs/registry`.
- [ ] Move the `data/` pin. In the same change, remove the old keys from the validator and from the documentation examples.

## Links

- Supersedes ADR-0002. Amends ADR-0005.
- Related ADRs: ADR-0003, ADR-0004, ADR-0009
- Plan: [`SPECS_v0.2.0.md`](../SPECS_v0.2.0.md)
