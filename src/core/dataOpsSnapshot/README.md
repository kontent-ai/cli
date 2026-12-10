# data-ops snapshot code (temporary copy)

This folder is a copy of the code `data-ops sync snapshot` uses to read and convert a content model, so `kontent model snapshot` writes the same files data-ops does.

- Source: [kontent-ai/data-ops](https://github.com/kontent-ai/data-ops) `main` at commit `7719935` (version 2.8.2), from `src/`. Paths here mirror the paths there.
- It is temporary. The CLI doesn't depend on `@kontent-ai/data-ops` because data-ops 2.x would grow the CLI's install from 53 MB to 108 MB. After the data-ops rewrite, a shared snapshot package replaces this folder.
- Lint and style tooling (ESLint, Biome) skip this folder, so it stays as data-ops wrote it. It is typechecked with the rest of the CLI. Knip ignores unused exports and types here, so each file stays whole.
- Code outside this folder uses the fetchers and `getRequiredIds` (the parts of `fetchModel`, so the CLI can tell one refused kind from another), `transformSyncModel`, `notNullOrUndefined`, the entity and file name constants, and the types.

## Changes from data-ops

Only imports and the client and logging seams changed, plus type-only assertions. No conversion logic changed.

| File | Change |
| --- | --- |
| `log.ts` | Replaced. data-ops prints warnings with `console` and `chalk`; this `logWarning` hands each one to `LogOptions.onWarning`, so the CLI collects them. |
| `modules/sync/generateSyncModel.ts` | Removed `saveSyncModel`, its types and the imports only it used (`node:fs/promises`, `node:path`, `chalk`, `package.json`, `logInfo`, `utils/files.js`, `constants/filename.js`). The CLI writes the folder itself. `LogOptions` is imported as a type. |
| `modules/sync/syncRun.ts` | Trimmed to the entity types `generateSyncModel.ts` imports (`SyncEntities`, `SyncEntitiesInternal`). |
| `utils/error.ts` | Trimmed to `throwError`, `skipKontentErrors`, `handleKontentErrors` and `simplifyAxiosErrors`. The `axios` import is replaced by an equivalent `isAxiosError` check in the file, since axios isn't a CLI dependency. `simplifyErrors` and `rethrowKontentErrors` are left out (`simplifyErrors` exits the process). |
| `utils/typeguards.ts` | Trimmed to `notNullOrUndefined`. |
| `modules/sync/modelTransfomers/elementTransformers.ts` | Type-only `as` assertions on the six returned element objects (custom, multiple choice, asset, taxonomy, linked items, URL slug). |
| `modules/sync/modelTransfomers/contentTypes.ts` | A type-only `as SyncTypeElement` assertion. |
| `modules/sync/modelTransfomers/spaceTransformers.ts` | A type-only `as SpaceSyncModel` assertion. |

The assertions are needed because the CLI compiles with `exactOptionalPropertyTypes` and data-ops doesn't. They change no emitted JavaScript.

Not copied: `modules/sync/syncSnapshot.ts`, `modules/sync/utils/entityAlias.ts`, `utils/client.ts`, `utils/files.ts`, `utils/number.ts`, `utils/kontentUrl.ts`, `utils/patchOperation.ts` and everything else under `src/` that the files above don't import.

## Comparing with data-ops

From the repository root, with a data-ops checkout at `../data-ops` on commit `7719935`:

```sh
for f in $(cd src/core/dataOpsSnapshot && find . -name '*.ts'); do
  diff -u "../data-ops/src/$f" "src/core/dataOpsSnapshot/$f"
done
```

The files not listed under "Changes from data-ops" show no difference.

## Updating the copy

1. Copy the same files from the new data-ops commit, then add any file they newly import.
2. Reapply the changes in the table and update the commit and version above.
3. Run the parity test (`test/unit/snapshotParity.test.ts`) with fixtures made by that data-ops version.
