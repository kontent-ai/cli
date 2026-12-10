# `kontent model snapshot`

<!-- reference:start -->
Take a snapshot of the environment's content model, the folder model generators and data-ops sync read

## Usage

```sh
kontent model snapshot [options]
```

## Options

| Option | Type | Description |
| --- | --- | --- |
| `--path` | string | Folder for the snapshot. Created when missing; otherwise it must be empty or hold a previous snapshot. Default: `./content-model`. |
| `--envId` | string | Environment ID (Guid). Falls back to the default set by `kontent environment use` |
| `--mapiKey` | string | Management API key. Falls back to the KONTENT_MAPI_KEY environment variable, then to the logged-in user's token |
| `--replaceEnvironment` | boolean | Replace a snapshot of another environment. Without it, such a folder is refused |

## Examples

```sh
# Take a snapshot of the default environment's content model in ./content-model
kontent model snapshot

# Take a snapshot of an environment's content model in a folder of your choice
kontent model snapshot --envId <id> --path kontent/content-model
```
<!-- reference:end -->

## What the folder holds

The snapshot holds the environment's content model in the format `data-ops sync snapshot`
writes: a `metadata.json` and one JSON file per kind (content types, snippets, taxonomies,
collections, asset folders, spaces, languages, live preview and workflows). Ids are removed
and references point to codenames. Model generators read it instead of calling the API, so
they need no key, and `data-ops sync run` applies it to another environment. The format is
described in [CONTENT_MODEL_SNAPSHOT.md](../../../../../CONTENT_MODEL_SNAPSHOT.md).

Commit the folder next to the generated models. A content model change then shows up in
review as a diff, and CI can regenerate models without credentials.

The command only reads from Kontent.ai. To apply a snapshot to another environment, use
`sync run` in [data-ops](https://github.com/kontent-ai/data-ops).

## What the command writes

- Everything is read before the folder is touched. A failed request leaves the previous
  folder as it was.
- Only what changed is written, and the files of kinds no longer captured are removed.
  `metadata.json` gets a new `generatedAt` only when something else changed, so a snapshot
  of an unchanged environment writes nothing.
- Other files in the folder are never touched. A folder that holds other files and isn't a
  snapshot is refused.
- A folder holds one environment. A snapshot of another environment is refused, and
  `--replaceEnvironment` replaces it on purpose.
- Content types, snippets and taxonomies are required: a 403 on one fails the snapshot. A
  403 on any other kind leaves it out, with a warning, and so are the kinds that refer to it
  (spaces and workflows refer to collections). `metadata.json` doesn't list them. If the
  folder already holds such a kind, the snapshot fails instead, so it never deletes what it
  couldn't read. Don't sync a kind that was left out: `data-ops sync run` would remove its
  entities from the target environment.
- Default values, guidelines and space root items point to assets and content items, which
  the snapshot looks up by id, as data-ops does. A deleted asset or item gives a warning,
  except a space's root item, which fails the snapshot. Any other failed lookup fails it too.
- Custom elements keep their `json_parameters`. The command says on stderr how many hold a
  value: Kontent.ai's documentation says never to store API keys there.

## Output

stdout gets the contents of `metadata.json`. What happened to the folder goes to stderr,
and `--logLevel none` still prints `metadata.json`.
