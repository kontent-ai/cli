# `kontent model pull`

<!-- reference:start -->
Pull the environment's content model into a folder of JSON files, one per entity

## Usage

```sh
kontent model pull [options]
```

## Options

| Option | Type | Description |
| --- | --- | --- |
| `--path` | string | Folder for the content model. Created when missing; otherwise it must be empty or hold a previous pull. Default: `./content-model`. |
| `--envId` | string | Environment ID (Guid). Falls back to the default set by `kontent environment use` |
| `--mapiKey` | string | Management API key. Falls back to the KONTENT_MAPI_KEY environment variable, then to the logged-in user's token |
| `--replaceEnvironment` | boolean | Replace a folder pulled from another environment. Without it, such a folder is refused |

## Examples

```sh
# Pull the default environment's content model into ./content-model
kontent model pull

# Pull an environment's content model into a folder of your choice
kontent model pull --envId <id> --path kontent/content-model
```
<!-- reference:end -->

## What the folder holds

The content model folder holds the environment's content model as Management API JSON,
one file per entity: the environment, content types, snippets, taxonomies, languages,
collections and workflows. Model generators and other tools read it instead of
calling the API, so they need no key. The format is described in
[CONTENT_MODEL.md](../../../../../CONTENT_MODEL.md).

Commit the folder next to the generated models. A content model change then shows
up in review as a diff, and CI can regenerate models without credentials.

The command only reads from Kontent.ai. To apply a content model to another
environment, use `sync run` in [data-ops](https://github.com/kontent-ai/data-ops).

## What the command writes

- Everything is fetched before the folder is touched. A failed request leaves the
  previous folder as it was.
- Only what changed is written, and the files of deleted entities are removed. A pull
  from an unchanged environment writes nothing.
- Other files in the folder are never touched. A folder that holds other files and
  isn't a content model folder is refused.
- A folder holds one environment. A folder pulled from another environment is
  refused, and `--replaceEnvironment` replaces it on purpose.
- Types and snippets are required: a 403 on either fails the pull. A 403 on any other
  kind leaves it out, with a warning, and the manifest doesn't list it. If the folder
  already holds that kind, the pull fails instead, so it never deletes what it
  couldn't read.
- A custom element's `json_parameters` is left out, because it can hold API keys.
  The command says on stderr how many it left out.

## Output

stdout gets the contents of `manifest.json`. What happened to the folder goes to
stderr, and `--logLevel none` still prints the manifest.
