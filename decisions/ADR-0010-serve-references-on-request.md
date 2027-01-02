# ADR-0010: Serve references on request from Cloudflare Workers

- **Status:** Proposed
- **Date:** 2027-01-02
- **Deciders:** @maehr
- **Tags:** infra

## Context and problem statement

GitHub Pages limits the site to 1 GB. Release v0.1.0 takes 961 MB, with four files for each reference. ADR-0008 removes the alias pages, so the same registry now takes 769 MB, with two files for each reference. There is space for about 70,000 more references. Each new work still uses part of that space.

ADR-0008 and ADR-0009 make one reference computable from a small profile. A server can therefore build a reference page when a client asks for it.

## Decision drivers

- The number of references must not control the number of files.
- The registry must not depend on one host.
- The association has a small budget.

## Considered options

1. **Stay static on GitHub Pages.** The registry stops growing.
2. **A static host without a size limit.** The number of files still grows with each reference.
3. **Cloudflare Workers through the Astro adapter.** Other pages stay static.
4. **A Node server.** It needs a machine to maintain.

## Decision

We propose **Option 3**. The same source must also build and run with `@astrojs/node`, so Option 4 stays available.

- `/id/ref/*` runs on request. All other pages stay static.
- A valid URL with an encoded colon (`%3A`) redirects to the literal colon.
- An unknown or malformed reference returns `404`.

Accept this ADR only after a feasibility test. The test measures CPU time, peak memory and latency for HTML, JSON-LD and invalid locators. These budgets apply to each request class at the 95th percentile:

| Measure       | Budget | Reason                                         |
| ------------- | ------ | ---------------------------------------------- |
| CPU time      | 10 ms  | Initial budget from the plan for the free tier |
| Peak memory   | 64 MB  | Proposed. Confirm against the platform limit   |
| Latency, warm | 200 ms | Proposed. Confirm before the test              |
| Latency, cold | 1 s    | Proposed. Confirm before the test              |

Check the current limits of the plan before the test.

## Consequences

### Positive

- The site falls to about 1,200 files and 100 MB.
- A new work adds list pages and one profile, not one page for each reference.

### Negative / trade-offs

- Reference pages depend on a running service and on its daily request limit.
- The maintainer must manage a Cloudflare account and a token.

### Follow-up actions

- [ ] Run the feasibility test and record the results here.
- [ ] Test the redirect of encoded colons for HTML and JSON-LD URLs. Keep the colons of the locator. Version 0.2.0 needs this test before its release.
- [ ] Choose the account and create the API token.
- [ ] Replace the Pages workflow. Keep the GitHub Pages deployment until the new site is confirmed.

## Links

- Related ADRs: ADR-0008, ADR-0009
- Plan: [`SPECS_v0.2.0.md`](../SPECS_v0.2.0.md), package 3
