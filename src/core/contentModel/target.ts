import { match } from "ts-pattern";
import type { Option } from "../lib/option.js";
import { isContentModelManifest } from "./manifest.js";

/** What the `--path` folder holds before a pull writes into it. */
export type PullTarget =
  | Readonly<{ kind: "missing" }>
  | Readonly<{ kind: "folder"; entries: ReadonlyArray<string>; manifestText: Option<string> }>;

export type PullTargetDecision =
  | Readonly<{ kind: "create" }>
  | Readonly<{ kind: "update" }>
  | Readonly<{ kind: "refuse"; reason: "has-other-files" | "foreign-manifest" }>;

/**
 * A pull overwrites and deletes the content model folder's own files in the target, such as
 * `manifest.json` or `types/*.json`, so only a folder that is missing, empty, or a previous
 * pull qualifies. A `manifest.json` proves a previous pull only when it is a content model
 * manifest: a web app's `public/` folder has one too.
 */
export const decidePullTarget = (target: PullTarget): PullTargetDecision =>
  match(target)
    .returnType<PullTargetDecision>()
    .with({ kind: "missing" }, () => ({ kind: "create" }))
    .with({ kind: "folder", manifestText: { kind: "some" } }, ({ manifestText }) =>
      isContentModelManifest(manifestText.value)
        ? { kind: "update" }
        : { kind: "refuse", reason: "foreign-manifest" },
    )
    .with({ kind: "folder", entries: [] }, () => ({ kind: "update" }))
    .otherwise(() => ({ kind: "refuse", reason: "has-other-files" }));
