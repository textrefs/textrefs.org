---
title: URL layout
description: How /id/, /reg/, /cite/, and /api/ fit together on textrefs.org.
sidebar:
  order: 8
---

TextRefs uses four URL prefixes, each with one job. Together they make every registry record citeable, browsable, machine-readable, and short-linkable.

| Prefix   | Role           | What lives there                                                                                                                                                                                                                                                        |
| -------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/id/`   | **Identifier** | The canonical URL of every record, persistent once the record is `active`. Each record is published twice: `/id/.../` (HTML) and a sibling `/id/....json` (JSON-LD).                                                                                                    |
| `/reg/`  | **Browse**     | The human registry browser: filter works and citation systems, then browse paginated reference lists from work pages. Links into `/id/`. Also serves two JSON-LD collections and one citation profile document for each work, so a client can see which passages exist. |
| `/cite/` | **Cite**       | Short, memorable URLs (`/cite/{work}/{locator}`) that redirect to the canonical `/id/` URL under the work's preferred citation system. Convenience only. Aliases MAY be retargeted. An `active` `/id/` URL is permanent.                                                |
| `/api/`  | **API docs**   | The OpenAPI document that describes the `/id/` URL contract, plus the JSON-LD `@context` at `/contexts/`.                                                                                                                                                               |

In one line:

> **`/id/` is the registry. `/reg/` browses it. `/cite/` shortcuts to it. `/api/` documents it.**

## One record, four URLs

Plato's _Republic_ 514a — the Stephanus passage where Socrates begins the Allegory of the Cave — is one canonical reference. Here is what each prefix gives you for it:

- **Canonical identifier** — the URL you cite, link from a paper, or paste into a tool:
  - `https://textrefs.org/id/ref/plato.republic:stephanus:514a/` (HTML for browsers)
  - `https://textrefs.org/id/ref/plato.republic:stephanus:514a.json` (JSON-LD for machines)
- **Browseable index** — the registry's human entry point, where readers find works, citation systems, and (via the work page) every reference:
  - `https://textrefs.org/reg/`
- **Short alias** — a memorable, hand-typeable shortcut that redirects to the canonical URL. It exists only for the work's preferred citation system, here Stephanus:
  - `https://textrefs.org/cite/plato.republic/514a`
- **Machine contract** — the OpenAPI that describes how `/id/` behaves, so a client knows it can append `.json` to any canonical URL:
  - `https://textrefs.org/api/`

## How machine clients discover the JSON

There is no `Accept`-header content negotiation. Every HTML record page advertises its JSON-LD sibling in the document head:

```html
<link
  rel="alternate"
  type="application/ld+json"
  href="/id/ref/plato.republic:stephanus:514a.json"
/>
```

A client either reads that `<link>` tag, or appends `.json` to the canonical URL. The JSON payload carries the JSON-LD `@context` at [`/contexts/v1.jsonld`](/contexts/v1.jsonld) and is valid JSON-LD by content.

This mirrors how arxiv.org publishes each paper at `/abs/{id}` and `/pdf/{id}` — two stable URLs, two representations, no negotiation needed.

## Collections and bulk data

Every `/id/` URL needs a key you already know. The `/reg/` collections give a client a starting point when it does not have one yet.

`/reg/` serves two static JSON-LD collections:

- `https://textrefs.org/reg/works.json` — every work in the registry
- `https://textrefs.org/reg/systems.json` — every citation system in the registry

Each collection wraps its records in one `@context` and one `@graph` array:

```json
{
  "@context": "https://textrefs.org/contexts/v1.jsonld",
  "@graph": [
    {
      "id": "https://textrefs.org/id/work/plato.republic",
      "key": "plato.republic",
      "type": "Work",
      "…": "…"
    }
  ]
}
```

Each item carries no `@context` of its own. The collection lists records of every status — active, draft, and retired — sorted by `key`.

For bulk use, five artifacts live under `/dump/`:

- `https://textrefs.org/dump/works.jsonl`
- `https://textrefs.org/dump/citation-systems.jsonl`
- `https://textrefs.org/dump/references.jsonl.gz`
- `https://textrefs.org/dump/mappings.jsonl`
- `https://textrefs.org/dump/datapackage.json` — a Frictionless data-package descriptor. It lists the four resources with a byte count and a `sha256:` hash for each.

The references file is gzipped and ends in `.gz`. Decompress it before you parse it. Its byte count and hash describe the `.gz` file.

Each `.jsonl` file holds one record per line, with no `@context`. Together they are the bulk-archive form of the registry.

The site is static, and the host sets each `Content-Type` from the file extension. A record or collection `.json` body is JSON-LD by content, but it arrives as `application/json`. A citation profile is plain JSON, and it arrives the same way. A `.gz` body arrives as `application/gzip`. A `.jsonl` body arrives as `application/octet-stream`. Parse each body by its documented shape. Do not parse it by the response header.

Use the small JSON-LD collection for a browser client. Use the `/dump/` files for a bulk consumer. See [`/api/`](/api/) for the full contract.

## Find a reference by its locator

This section is the machine path. For the same lookup by hand, use the finder at [`/find/`](/find/), which does exactly these steps in the browser; [Find a reference](/get-started/finding-references/) describes it.

If you know the work key, the citation system key and the locator, join them with colons. No lookup is necessary:

```text
https://textrefs.org/id/ref/plato.republic:stephanus:514a.json
```

A `404` means that the registry does not have this passage. See [Identifier syntax](/standard/identifier-syntax/) for the spelling rules.

To see which passages a work has, read its citation profiles at `/reg/work/{work_key}/profile.json`. The document has one profile for each citation system of the work. This is a shortened example:

```json
{
  "work_key": "plato.republic",
  "preferred_citation_system_key": "stephanus",
  "profiles": {
    "stephanus": {
      "status": "draft",
      "created": "2026-05-31",
      "modified": "2026-08-12",
      "runs": [],
      "locators": ["327a", "327b", "514a"],
      "exceptions": {}
    }
  }
}
```

Obey these rules when you read a profile:

- Use the citation system that you cite. The same locator under two systems denotes a different passage.
- Expand each entry of `runs`. The run `{ "prefix": "1.", "from": 1, "to": 3 }` stands for `1.1`, `1.2` and `1.3`.
- Add the entries of `locators`. Together they are all registered passages.
- Read the status of a passage from `exceptions`. If it has no entry there, the status of the profile applies.
- Read `preferred_citation_system_key` only for the `/cite/{work_key}/{locator}` alias. It does not change identity.

The [specification](/standard/specification/#citation-profiles) defines the document. The largest profile is about 130 KB. Read `/dump/references.jsonl.gz` if you need the resolver targets of many passages.

:::note[Identifiers from v0.1.0]
Release v0.1.0 used UUIDs in `/id/ref/` URLs. They do not resolve from v0.2.0 onward. To translate one, find it in the `references.jsonl.gz` file of the [v0.1.0 release](https://github.com/textrefs/textrefs.org/releases/tag/v0.1.0). Apply the key table of [ADR-0008](https://github.com/textrefs/textrefs.org/tree/main/decisions) to the work and system keys.
:::

## Why four prefixes, not one

Persistent-identifier systems separate concerns. DOI and ORCID each have a canonical resolver URL that _is_ the API. Their documentation lives at a stable but distinct path. W3ID and PURL add short-alias redirects on top. TextRefs follows the same pattern:

- The identifier (`/id/`) is the contract. It must be stable across editions, providers, and resolver implementations, and persistent once the record is `active`.
- The browser (`/reg/`) is the discovery surface. It can change shape and add features, and citations do not break.
- The alias (`/cite/`) is convenience. Short URLs resolve back to the canonical identifier via `<link rel="canonical">`. An alias exists only for a work's preferred citation system, and it MAY be retargeted if that preference changes. `/id/` is never retargeted.
- The docs (`/api/`) describe the contract for anyone who integrates against `/id/`.

If you only remember one thing: **cite the `/id/` URL, browse from `/reg/`, share the `/cite/` shortcut, and read `/api/` to integrate.**
