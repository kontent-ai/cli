# Snapshot parity fixture, every kind

A hand-made environment covering what `../snapshotParity` lacks: spaces, asset folders, enabled live preview, a custom element with `json_parameters`, default values and guidelines pointing to assets and items, and a deleted asset and item.

- `environmentModel.json`: the input of data-ops' `transformSyncModel`, the Management API v2 shapes of every kind plus the assets and items the content model points to. The ids are made up.
- `snapshot/`: what data-ops 2.8.2 (`main` at `7719935`) made of it. `transformSyncModel` was run from a local data-ops checkout with `tsx`, and each entity was written as `saveSyncModel` writes it (`JSON.stringify(value, null, 2)`, no final newline).

`test/unit/snapshotParity.test.ts` runs `environmentModel.json` through the CLI's conversion and compares the result with `snapshot/` file by file. After changing `environmentModel.json`, make `snapshot/` again the same way.
