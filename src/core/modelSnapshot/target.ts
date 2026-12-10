import { match } from "ts-pattern";
import { isNone, isSome, type Option } from "../lib/option.js";
import { kindFileNames, type SnapshotKind, snapshotKinds } from "./kinds.js";
import { type ExistingMetadata, parseExistingMetadata } from "./metadata.js";

/** What the `--path` folder holds before a snapshot writes into it. */
export type SnapshotTarget =
  | Readonly<{ kind: "missing" }>
  | Readonly<{ kind: "folder"; entries: ReadonlyArray<string>; metadataText: Option<string> }>;

export type SnapshotTargetRequest = Readonly<{ envId: string; shouldReplaceEnvironment: boolean }>;

export type SnapshotTargetDecision =
  | Readonly<{ kind: "create" }>
  /** `heldKinds`: the kinds the folder already holds for this environment. */
  | Readonly<{ kind: "update"; heldKinds: ReadonlyArray<SnapshotKind> }>
  | Readonly<{ kind: "refuse"; reason: "has-other-files" | "foreign-metadata" }>
  | Readonly<{ kind: "other-environment"; folderEnvId: string }>;

/**
 * A snapshot overwrites and deletes the snapshot files in the target, so only a folder that is
 * missing, empty, or a previous snapshot qualifies. A `metadata.json` proves a previous snapshot
 * only when it names the environment by GUID, as data-ops' and the CLI's both do.
 *
 * A folder holds one environment: taking another one into it would silently swap every file, so
 * it takes `shouldReplaceEnvironment`. A replaced folder holds nothing of the new environment.
 */
export const decideSnapshotTarget = (
  target: SnapshotTarget,
  request: SnapshotTargetRequest,
): SnapshotTargetDecision =>
  match(target)
    .returnType<SnapshotTargetDecision>()
    .with({ kind: "missing" }, () => ({ kind: "create" }))
    .with({ kind: "folder", metadataText: { kind: "some" } }, ({ entries, metadataText }) => {
      const metadata = parseExistingMetadata(metadataText.value);
      if (isNone(metadata)) {
        return { kind: "refuse", reason: "foreign-metadata" };
      }
      if (isSameEnvironment(metadata.value.generatedFromEnvironmentId, request.envId)) {
        return { kind: "update", heldKinds: heldKinds(metadata.value, entries) };
      }
      return request.shouldReplaceEnvironment
        ? { kind: "update", heldKinds: [] }
        : { kind: "other-environment", folderEnvId: metadata.value.generatedFromEnvironmentId };
    })
    .with({ kind: "folder", entries: [] }, () => ({ kind: "update", heldKinds: [] }))
    .otherwise(() => ({ kind: "refuse", reason: "has-other-files" }));

/** Environment ids are GUIDs, and a GUID's letters may come in either case. */
const isSameEnvironment = (folderEnvId: string, envId: string): boolean =>
  folderEnvId.toLowerCase() === envId.toLowerCase();

/**
 * The kinds `entities` lists, or, in a snapshot data-ops 2.8 wrote, which doesn't record them,
 * the kinds that have a file.
 */
const heldKinds = (
  metadata: ExistingMetadata,
  entries: ReadonlyArray<string>,
): ReadonlyArray<SnapshotKind> => {
  const { entities } = metadata;
  return isSome(entities)
    ? snapshotKinds.filter((kind) => entities.value.includes(kind))
    : snapshotKinds.filter((kind) => kindFileNames(kind).some((name) => entries.includes(name)));
};
