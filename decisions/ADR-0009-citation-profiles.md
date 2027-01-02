# ADR-0009: Derive references from citation profiles

- **Status:** Accepted
- **Date:** 2027-01-02
- **Deciders:** @maehr
- **Tags:** spec, data-model

## Context and problem statement

Release v0.1.0 publishes four files for each reference. They take 861 MB of the 1 GB that GitHub Pages allows. The locator index of a work repeats one UUID for each locator, although the locators follow simple sequences.

With readable identifiers (ADR-0008), a reference follows from its work, its system and its locator. Only one fact remains: whether the locator is registered.

## Decision drivers

- Publish the membership of a work in a small file.
- Check one locator without a list of all references.
- Keep one rule for the compiler, the finder and a later server.

## Considered options

1. **Keep one index entry for each reference.**
2. **Publish the authored ranges.** They have eight kinds, and each client must implement all of them.
3. **Publish integer runs and single locators.** One kind covers all works.

## Decision

We choose **Option 3**. Each work has one document at `/reg/work/{key}/profile.json`. It holds one citation profile for each citation system of the work.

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

- A run appends each integer from `from` through `to` to the literal prefix, without leading zeros.
- The registered locators are the union of all runs and all single locators.
- A reference inherits the status and the dates of its profile.
- An exception changes the status of one registered locator and can name its successor. The locator stays registered.
- A run describes single points. It is not a passage range.
- Resolver templates stay internal. Records and dumps contain the final URLs.

The compiler derives the runs from the final locator list. An author does not write them. The shared functions are in `standard/resolve.ts`.

## Consequences

### Positive

- All profiles together take 322 KB for 242,283 references. The largest takes 131 KB.
- A lookup is a set test and a binary search. It never expands a work.
- The document names every citation system of a work.

### Negative / trade-offs

- A client expands the runs when it needs a full list.
- A status that differs inside one work needs an exception entry.

### Follow-up actions

- [x] Publish the profiles and use them in `/find/`.
- [x] Check in `scripts/validate-data.ts` that each profile expands to the exact references.
- [ ] Let an author write status exceptions in the registry source, before the first promotion to `active`.

## Links

- Related ADRs: ADR-0005, ADR-0008, ADR-0010
- Related issues / PRs: #91
