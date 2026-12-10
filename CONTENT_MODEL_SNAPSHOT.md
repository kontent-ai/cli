# Content model snapshot

A content model snapshot holds one environment's content model in a folder: a `metadata.json` and one JSON file per kind of entity. `kontent model snapshot` and `data-ops sync snapshot` write it. Model generators read it, and `data-ops sync run` applies it to another environment. This spec calls the tools that read it readers.

This is format version 1.0. data-ops 2.8 writes the same entity files, with a `metadata.json` that predates format 1.0 (see [Snapshots data-ops 2.8 wrote](#snapshots-data-ops-28-wrote)).

## The folder

```text
content-model/
├── metadata.json              what the snapshot holds and where it came from
├── contentTypes.json
├── contentTypeSnippets.json
├── taxonomyGroups.json
├── collections.json
├── assetFolders.json
├── spaces.json
├── languages.json
├── livePreview.json
└── workflows.json
```

| Entity (in `entities`) | File | Holds |
|---|---|---|
| `contentTypes` | `contentTypes.json` | a list of content types |
| `contentTypeSnippets` | `contentTypeSnippets.json` | a list of content type snippets |
| `taxonomies` | `taxonomyGroups.json` | a list of taxonomy groups |
| `collections` | `collections.json` | a list of collections |
| `assetFolders` | `assetFolders.json` | a tree of asset folders |
| `spaces` | `spaces.json` | a list of spaces |
| `languages` | `languages.json` | a list of languages |
| `livePreview` | `livePreview.json` | one object: whether live preview is enabled |
| `workflows` | `workflows.json` | a list of workflows |

## `metadata.json`

```json
{
  "formatVersion": "1.0",
  "generatedAt": "2026-12-10T09:00:00.000Z",
  "generatedWithVersion": "1.5.0",
  "generatedFromEnvironmentId": "11111111-2222-3333-4444-555555555555",
  "entities": ["contentTypes", "contentTypeSnippets", "taxonomies", "collections", "assetFolders", "spaces", "languages", "livePreview", "workflows"]
}
```

| Field | Meaning |
|---|---|
| `formatVersion` | `"MAJOR.MINOR"`, a string. This spec is `"1.0"`. |
| `generatedAt` | When the snapshot was taken, as an ISO 8601 UTC timestamp. |
| `generatedWithVersion` | The version of the tool that wrote it: the CLI's version, or data-ops'. |
| `generatedFromEnvironmentId` | The environment the snapshot came from, as a GUID in lowercase with hyphens. |
| `entities` | The kinds the snapshot holds, in the table's order. Each has its file. |

## The entity files

- Each file holds what data-ops' conversion makes of the Management API v2 objects: ids, external ids and last-modified dates are removed, and references point to codenames. Default values and guidelines name assets and content items by codename and external id.
- Workflows also keep their `scheduled_step`, without its id, right after `published_step`. data-ops 2.8 leaves it out.
- Custom elements keep their `json_parameters`. [Kontent.ai's documentation](https://kontent.ai/learn/docs/custom-elements#a-how-to-use-json-parameters) says never to store API keys or other sensitive data there.
- Files are JSON indented with two spaces, with no final newline, as data-ops writes them.

## Reading a snapshot

- `metadata.json` is required. Fail with a clear message when it's missing, or when `formatVersion` has a major version other than 1.
- `generatedFromEnvironmentId` must be a GUID.
- When `entities` is present, it decides which kinds the snapshot holds. A listed kind whose file is missing is an error. A kind that isn't listed isn't in the snapshot, even when its file is there.
- Join snippet elements to their snippets by codename.
- Ignore fields and files you don't know: a minor version only adds things.
- Accept `\r\n` line endings. Git on Windows may convert them on checkout.

## Snapshots data-ops 2.8 wrote

data-ops 2.8's `metadata.json` has `generatedAt`, `generatedWithVersion` and `generatedFromEnvironmentId`, but no `formatVersion` and no `entities`. Readers that accept it take the kinds that have a file. `kontent model snapshot` updates such a folder and adds the missing fields.

## How `kontent model snapshot` updates the folder

```sh
kontent model snapshot [--path <dir>] [--envId <id>] [--mapiKey <key>] [--replaceEnvironment]
```

- **Nothing is written until everything is read.** A failed request, or a content model data-ops' conversion can't convert, leaves the folder as it was.
- **Only snapshot folders are updated.** The target must be missing, empty, or a previous snapshot: a folder whose `metadata.json` names the environment by GUID. Anything else is refused.
- **One folder, one environment.** A snapshot of another environment is refused unless `--replaceEnvironment` is passed.
- **Only changed files are written.** An unchanged file stays as it is, modified time included. The files of kinds no longer captured are removed, `webSpotlight.json` (data-ops' older name for `livePreview.json`) included. Other files in the folder stay.
- **`metadata.json` changes only with the snapshot.** It gets a new `generatedAt` and `generatedWithVersion` only when an entity file or another `metadata.json` field changed, so an unchanged environment gives no diff.
- **Kinds the credential can't read.** `contentTypes`, `contentTypeSnippets` and `taxonomies` are required: a 403 on one fails the snapshot. A 403 on any other kind leaves it out, with a warning, and so are the kinds that refer to it (spaces and workflows refer to collections). If the folder already holds a kind that would be left out, the snapshot fails instead. Don't sync a kind that was left out: `data-ops sync run` reads a kind without a file as empty and would remove its entities from the target environment.
- **Referenced assets and items are looked up as data-ops does.** A deleted asset or item gives a warning: a default value drops the reference, and guidelines keep the old id. A space whose root item is missing fails the snapshot, and so does any failed lookup.

## Versioning

- **Minor** (`1.0` to `1.1`): new kinds, new fields. Readers of `1.x` keep working.
- **Major** (`1.x` to `2.0`): anything that could break a reader, such as a renamed or removed file or field, or a changed meaning.
