# Content model folder

A content model folder holds one environment's content model as plain Management API JSON, one file per entity. `kontent model pull` writes it. Model generators read it, and so does any other tool that needs the content model. This spec calls all of them readers.

**Status:** format version 1.0, waiting for the [sign-offs](#sign-off). The format can still change until all of them are in.

## Why a folder

- **Generators only read files.** They need no API key, no environment id and no network.
- **Fetching lives in one place.** The CLI already handles sign-in, the default environment, paging and retries.
- **The sign-in never leaves the CLI.** `kontent login` keeps its token in the system's credential store, and no command prints it. The token is the user's own sign-in, valid for every environment they can access. Generators get plain files with no credential in them.
- **Changes become reviewable.** A committed folder shows every content model change as a diff, and CI can regenerate models from it without credentials.

## What the folder looks like

```text
content-model/
├── manifest.json        what this folder contains
├── environment.json     the environment it came from
├── types/               one file per content type
│   ├── article.json
│   └── author.json
├── snippets/            one file per content type snippet
├── taxonomies/          one file per taxonomy group
├── languages/           one file per language, named by id
├── collections/         one file per collection
└── workflows/           one file per workflow
```

## What version 1 contains

Version 1 contains seven kinds of entity. Each kind comes from one Management API v2 endpoint:

| Kind | Stored in | Endpoint | The API answers with | Paged | Required |
|---|---|---|---|---|---|
| `environment` | `environment.json` | [`GET /projects/{environment_id}`](https://kontent.ai/learn/docs/apis/management-api-v2/environments#retrieve-environment-information) | one object | no | no |
| `types` | `types/` | [`GET …/types`](https://kontent.ai/learn/docs/apis/management-api-v2/content-types#list-content-types) | `{ types, pagination }` | yes | yes |
| `snippets` | `snippets/` | [`GET …/snippets`](https://kontent.ai/learn/docs/apis/management-api-v2/content-type-snippets#list-content-type-snippets) | `{ snippets, pagination }` | yes | yes |
| `taxonomies` | `taxonomies/` | [`GET …/taxonomies`](https://kontent.ai/learn/docs/apis/management-api-v2/taxonomy-groups#list-taxonomy-groups) | `{ taxonomies, pagination }` | yes | no |
| `languages` | `languages/` | [`GET …/languages`](https://kontent.ai/learn/docs/apis/management-api-v2/languages#list-languages) | `{ languages, pagination }` | yes | no |
| `collections` | `collections/` | [`GET …/collections`](https://kontent.ai/learn/docs/apis/management-api-v2/collections#list-collections) | `{ collections, last_modified }` | no | no |
| `workflows` | `workflows/` | [`GET …/workflows`](https://kontent.ai/learn/docs/apis/management-api-v2/workflows#retrieve-workflows) | an array | no | no |

The CLI reads paged endpoints to the last page: it sends `pagination.continuation_token` back in the `x-continuation` header until the token is `null`.

These seven kinds are what the generators read today. The JS generators' Delivery models use all of them; the .NET generator uses types and snippets.

### Required and best-effort kinds

- **Required:** `types` and `snippets`. Every folder has them, because every generator needs them.
- **Best-effort:** every other kind. A role that can't read one of them, say workflows, still gets a folder: the kind is left out of the manifest's `kinds`, so the .NET generator, which needs only types and snippets, keeps working.

### Left out on purpose

- **Content** (content items, language variants, assets). It isn't part of the content model, and it has no size limit.
- **Webhooks.** The webhook object contains the webhook's `secret`.
- **Roles, spaces, asset folders, custom apps and preview configuration.** No generator needs them yet, and roles exist only on some plans. Any of them can be added later in a minor version.

## Entity files

- **One entity per file.** The file holds the entity exactly as the Management API v2 reference documents it, for example the [content type object](https://kontent.ai/learn/docs/apis/management-api-v2/content-types#content-type-object).
- **No response wrapper.** The wrapper's array (`types`, `snippets` and so on) and its `pagination` are gone. For collections, the environment-wide `last_modified` from the response is dropped too.
- **JSON as the API sent it.** Keys are snake_case, and every field the API returned is kept, ids and `last_modified` included, along with fields this spec never mentions. It is not the shape of any SDK's models. Management models need the ids: the .NET generator emits each type's id.
- **One field is left out.** A custom element's `json_parameters` is never written. It is free-form configuration that can hold API keys, the field is optional in the API's own object, no generator reads it, and a key committed to git can't be taken back. It can come back behind an option in a minor version if a reader needs it.

### File names

A file is named after its entity:

- **Languages:** always `<id>.json`. Language codenames don't follow the codename rules: they're generated from the language's name (`French_–_Switzerland`), and the docs recommend replacing them with a short one (`fr-CH`). An id keeps the file name the same when that happens.
- **Every other kind:** `<codename>.json` when the codename contains only lowercase letters, digits and underscores, and isn't a name Windows reserves (`con`, `prn`, `aux`, `nul`, `com1`–`com9`, `lpt1`–`lpt9`). `<id>.json` otherwise.

Codenames that follow the [Kontent.ai codename rules](https://kontent.ai/learn/docs/apis/management-api-v2/references) always get a `<codename>.json` file, unless the codename is one of the Windows reserved names. A name that says which entity a file holds keeps diffs readable in review.

**Readers must not rely on file names.** Read every `*.json` in a kind's folder, and take the codename and id from inside the file.

### Entity order

One file per entity can't keep the order in which the API returned a kind's entities, and the order of files in a folder differs between file systems. A reader whose output depends on the order sorts each kind's entities by codename, with an ordinal comparison: by UTF-16 code unit, as JavaScript's default `sort` and .NET's `string.CompareOrdinal` compare. A generator that can also fetch live sorts the same way there, so a run from the folder and a live run give the same output.

## environment.json

The [environment information](https://kontent.ai/learn/docs/apis/management-api-v2/environments#retrieve-environment-information) response as the API returned it: `id`, `name`, `environment` and `is_production`.

The JS generators read it for the Project, Environment and Id lines in the header of every generated file, so their output from a folder matches their output from the API. It holds no timestamps, and it changes only when someone renames the project or the environment, or marks another environment as production. Readers that don't need it can skip it.

## manifest.json

```json
{
  "format_version": "1.0",
  "environment_id": "975bf280-fd91-488c-994c-2f04416e5ee3",
  "management_api_version": "v2",
  "kinds": [
    "environment",
    "types",
    "snippets",
    "taxonomies",
    "languages",
    "collections",
    "workflows"
  ]
}
```

| Field | Meaning |
|---|---|
| `format_version` | The version of this spec the folder follows, as `MAJOR.MINOR`. |
| `environment_id` | The environment the folder was pulled from. |
| `management_api_version` | The Management API version the entity files come from. |
| `kinds` | Every kind the folder contains. A kind that isn't listed wasn't pulled: the user's role couldn't read it, or the format version predates it. A kind that is listed but has no files is empty. |

- Keys are snake_case like the API's own JSON, so a reader can use one naming policy for the whole folder.
- There's no timestamp and no producer, such as the CLI's version. A timestamp changes on every run and a producer on every CLI upgrade, and either would turn an unchanged environment into a diff.

## Writing rules

- UTF-8 without a BOM, 2-space indentation, `\n` line endings, and a newline at the end of every file.
- Object keys stay in the order the API returned them.
- Pulling an unchanged environment twice gives byte-identical files, and the second pull writes nothing.

## How a pull updates the folder

- **Nothing is written until everything is fetched.** The CLI fetches every kind before it touches the folder. A failed pull leaves the previous folder as it was.
- **One folder, one environment.** When the folder's `environment_id` differs from the environment being pulled, the pull stops, names both and writes nothing. Replacing the folder with another environment's content model takes `--replaceEnvironment`. A replaced folder counts as holding none of its kinds, so a 403 on a best-effort kind leaves that kind out and removes the old environment's files.
- **Kinds the user can't read.** A 403 on a required kind fails the pull. A 403 on a best-effort kind leaves the kind out, with a warning, unless the folder already holds it: then the pull fails and writes nothing. A pull never deletes data it couldn't read, and never mixes fresh and stale kinds. Any other failed request fails the pull.
- **Only changed files are touched.** New and changed files are written, and the files of entities deleted from the environment are removed. A file whose content didn't change stays as it is, modified time included, so build tools and file watchers that compare timestamps see no change.
- **Only the folder's own files are managed.** The CLI writes and removes only `manifest.json`, `environment.json` and the `*.json` files directly inside the kind folders. Anything else in the folder stays.
- **Only content model folders are updated.** The target must be missing, empty, or a folder a previous pull wrote: one whose `manifest.json` has `format_version`, `environment_id` and `kinds`. Any other `manifest.json`, such as a web app's, doesn't count. The CLI refuses any other target and touches nothing.
- **An interrupted pull is fixed by the next one.** If the CLI stops while writing, the folder can hold a mix of old and new files. The manifest is always written first, so the next pull still recognises the folder and completes it.

## Reading the folder

- Read `manifest.json` first. Fail with a clear message when its major version is one you don't know.
- Ignore fields, files and kinds you don't know. A minor version only adds things.
- Fail with a clear message when a kind you need isn't in `kinds`. Only `types` and `snippets` are always there.
- Treat a listed kind whose folder is missing as empty. Git doesn't keep empty folders, so a committed folder loses them on clone.
- Find a kind's folder through the table in [What version 1 contains](#what-version-1-contains), never by using a `kinds` value as a path. Read only `manifest.json`, `environment.json` and the `*.json` files directly inside the kind folders.
- Accept `\r\n` line endings too. Git on Windows may convert line endings on checkout.
- Sort by codename when your output depends on the order of entities, as [Entity order](#entity-order) describes.

## Versioning

- **Minor** (`1.0` → `1.1`): new kinds, new manifest fields. Readers of `1.x` keep working.
- **Major** (`1.x` → `2.0`): anything that could break an existing reader, such as a renamed or removed folder, file or manifest field, a different file name rule, or a changed meaning.
- A field the Management API adds to its objects isn't a format change. It appears in the files.

## Pulling

```sh
kontent model pull [--path <dir>] [--envId <id>] [--mapiKey <key>] [--replaceEnvironment]
```

- **Path:** `--path`, where to write the folder. Default: `./content-model`.
- **Environment:** `--envId`, or the default set by `kontent environment use`.
- **Credentials:** `--mapiKey`, then the `KONTENT_MAPI_KEY` environment variable, then the `kontent login` session. The first one found wins. A signed-in user needs no key.
- **Another environment:** `--replaceEnvironment` replaces a folder pulled from another environment. Without it, the pull refuses that folder.
- **Output:** stdout gets the contents of `manifest.json`. Progress, warnings and errors go to stderr, including the kinds left out and how many `json_parameters` were left out.

## Committing the folder

We recommend committing the folder next to the generated models. Content model changes then show up in review, and CI can regenerate models from it without credentials.

The folder leaves out the custom elements' `json_parameters`, where some integrations keep API keys, so a committed folder doesn't carry them.

## data-ops snapshots

data-ops' `sync snapshot` also writes a content model to a folder, in a different format on purpose. It removes ids and rewrites references to codenames and external ids, so the model can be applied to another environment. It stores each kind in one file, and its `metadata.json` records the data-ops version. A content model folder keeps the API's JSON with ids, so nothing is lost.

Neither tool reads or writes the other's folder: `kontent model pull` refuses a target without a content model `manifest.json`, and sync reads `contentTypes.json`, which a content model folder doesn't have.

## Sign-off

- [ ] CLI owner
- [ ] .NET model generator owner
- [ ] JS model generator maintainer
- [ ] data-ops owner (the naming and the reserved `kontent model push`)
