import {
  entityToFilenames,
  type SyncEntityName,
  syncEntities,
  syncEntityDependencies,
} from "../dataOpsSnapshot/modules/sync/constants/entities.js";
import type { EnvironmentModel } from "../dataOpsSnapshot/modules/sync/generateSyncModel.js";

/** A kind of entity a snapshot holds, named as in data-ops' `--entities` and `metadata.json`'s `entities`. */
export type SnapshotKind = SyncEntityName;

/** Every kind, in data-ops' order, which is also the order of `entities` in `metadata.json`. */
export const snapshotKinds: ReadonlyArray<SnapshotKind> = syncEntities;

const requiredKinds: ReadonlySet<SnapshotKind> = new Set([
  "contentTypes",
  "contentTypeSnippets",
  "taxonomies",
]);

/** Model generators need these, so a snapshot always holds them. Every other kind is best-effort. */
export const isRequiredKind = (kind: SnapshotKind): boolean => requiredKinds.has(kind);

/** The file a kind is written to. */
export const kindFileName = (kind: SnapshotKind): string => entityToFilenames[kind][0];

/** Every file name a kind may have in a folder: older data-ops versions wrote `livePreview` to `webSpotlight.json`. */
export const kindFileNames = (kind: SnapshotKind): ReadonlyArray<string> => entityToFilenames[kind];

export const isSnapshotFileName = (name: string): boolean =>
  snapshotKinds.some((kind) => kindFileNames(kind).includes(name));

/** The other kinds whose entities a kind's file refers to, so it can't be written without them. */
export const kindDependencies = (kind: SnapshotKind): ReadonlyArray<SnapshotKind> =>
  syncEntityDependencies[kind].filter((dependency) => dependency !== kind);

/** What the Management API gives for each kind, as data-ops' conversion takes it. */
export type KindData = Readonly<{
  contentTypes: EnvironmentModel["contentTypes"];
  contentTypeSnippets: EnvironmentModel["contentTypeSnippets"];
  taxonomies: EnvironmentModel["taxonomyGroups"];
  collections: EnvironmentModel["collections"];
  assetFolders: EnvironmentModel["assetFolders"];
  spaces: EnvironmentModel["spaces"];
  languages: EnvironmentModel["languages"];
  livePreview: EnvironmentModel["livePreview"];
  workflows: EnvironmentModel["workflows"];
}>;
