# Snapshot parity fixture

Copied from `lib/testing/` of a local model-generator-js branch, `feat/content-model-folder` at commit `7d92fc6`. That branch isn't pushed yet, so the commit isn't on GitHub and its hash may change. Once it's pushed, point this README at the pushed commit in [kontent-ai/model-generator-js](https://github.com/kontent-ai/model-generator-js).

It holds two folders:

- `management-api/`: one environment's recorded Management API v2 responses, one JSON file per entity. `environment.json` (the environment's information) isn't copied: the snapshot doesn't use it.
- `snapshot/`: the snapshot data-ops 2.8.2 (`main` at `7719935`) made from those responses with `transformSyncModel` and `saveSyncModel`. It holds `contentTypes`, `contentTypeSnippets`, `taxonomies`, `languages`, `collections` and `workflows`, with no assets or items.

`test/unit/snapshotParity.test.ts` runs `management-api/` through the CLI's conversion and compares the result with `snapshot/` file by file. Refresh both folders together from model-generator-js.
