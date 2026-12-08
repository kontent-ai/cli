import { match } from "ts-pattern";
import { isNone, type Option } from "../lib/option.js";
import { parseContentModelManifest } from "./manifest.js";

/** What the `--path` folder holds before a pull writes into it. */
export type PullTarget =
  | Readonly<{ kind: "missing" }>
  | Readonly<{ kind: "folder"; entries: ReadonlyArray<string>; manifestText: Option<string> }>;

export type PullTargetRequest = Readonly<{ envId: string; shouldReplaceEnvironment: boolean }>;

export type PullTargetDecision =
  | Readonly<{ kind: "create" }>
  /** `heldKinds`: the kinds the folder already holds for this environment. */
  | Readonly<{ kind: "update"; heldKinds: ReadonlyArray<string> }>
  | Readonly<{ kind: "refuse"; reason: "has-other-files" | "foreign-manifest" }>
  | Readonly<{ kind: "other-environment"; folderEnvId: string }>;

/**
 * A pull overwrites and deletes the content model folder's own files in the target, such as
 * `manifest.json` or `types/*.json`, so only a folder that is missing, empty, or a previous
 * pull qualifies. A `manifest.json` proves a previous pull only when it is a content model
 * manifest: a web app's `public/` folder has one too.
 *
 * A folder holds one environment: pulling another one into it would silently swap every file,
 * so it takes `shouldReplaceEnvironment`. A replaced folder holds nothing of the new environment.
 */
export const decidePullTarget = (
  target: PullTarget,
  request: PullTargetRequest,
): PullTargetDecision =>
  match(target)
    .returnType<PullTargetDecision>()
    .with({ kind: "missing" }, () => ({ kind: "create" }))
    .with({ kind: "folder", manifestText: { kind: "some" } }, ({ manifestText }) => {
      const manifest = parseContentModelManifest(manifestText.value);
      if (isNone(manifest)) {
        return { kind: "refuse", reason: "foreign-manifest" };
      }
      if (isSameEnvironment(manifest.value.environment_id, request.envId)) {
        return { kind: "update", heldKinds: manifest.value.kinds };
      }
      return request.shouldReplaceEnvironment
        ? { kind: "update", heldKinds: [] }
        : { kind: "other-environment", folderEnvId: manifest.value.environment_id };
    })
    .with({ kind: "folder", entries: [] }, () => ({ kind: "update", heldKinds: [] }))
    .otherwise(() => ({ kind: "refuse", reason: "has-other-files" }));

/** Environment ids are GUIDs, and a GUID's letters may come in either case. */
const isSameEnvironment = (folderEnvId: string, envId: string): boolean =>
  folderEnvId.toLowerCase() === envId.toLowerCase();
