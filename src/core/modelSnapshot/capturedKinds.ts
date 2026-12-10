import { isRequiredKind, kindDependencies, type SnapshotKind, snapshotKinds } from "./kinds.js";

/** A best-effort kind the snapshot doesn't hold: refused itself, or depending on a refused kind. */
export type LeftOutKind =
  | Readonly<{ kind: SnapshotKind; cause: "forbidden" }>
  | Readonly<{
      kind: SnapshotKind;
      cause: "dependency";
      dependencies: ReadonlyArray<SnapshotKind>;
    }>;

export type CapturedKindsDecision =
  | Readonly<{
      kind: "capture";
      /** In the order of `snapshotKinds`. */
      captured: ReadonlyArray<SnapshotKind>;
      leftOut: ReadonlyArray<LeftOutKind>;
    }>
  | Readonly<{ kind: "required-forbidden"; kinds: ReadonlyArray<SnapshotKind> }>
  | Readonly<{ kind: "held-left-out"; leftOut: ReadonlyArray<LeftOutKind> }>;

/**
 * A required kind the credential can't read fails the snapshot. A best-effort one is left out,
 * and so is every kind that refers to it, since data-ops' conversion can't write that kind
 * correctly without it: refused collections leave out spaces and workflows. A kind the folder
 * already holds fails the snapshot instead, because leaving it out would delete its file, and a
 * snapshot never deletes what it couldn't read.
 */
export const decideCapturedKinds = (
  forbidden: ReadonlyArray<SnapshotKind>,
  heldKinds: ReadonlyArray<SnapshotKind>,
): CapturedKindsDecision => {
  const forbiddenRequired = snapshotKinds.filter(
    (kind) => forbidden.includes(kind) && isRequiredKind(kind),
  );
  if (forbiddenRequired.length > 0) {
    return { kind: "required-forbidden", kinds: forbiddenRequired };
  }

  const leftOut = snapshotKinds.flatMap((kind) => leftOutFor(kind, forbidden));
  const heldLeftOut = leftOut.filter(({ kind }) => heldKinds.includes(kind));
  if (heldLeftOut.length > 0) {
    return { kind: "held-left-out", leftOut: heldLeftOut };
  }

  return {
    kind: "capture",
    captured: snapshotKinds.filter((kind) => !leftOut.some((entry) => entry.kind === kind)),
    leftOut,
  };
};

const leftOutFor = (
  kind: SnapshotKind,
  forbidden: ReadonlyArray<SnapshotKind>,
): ReadonlyArray<LeftOutKind> => {
  if (forbidden.includes(kind)) {
    return [{ kind, cause: "forbidden" }];
  }
  // data-ops lists dependencies transitively, so one pass finds them all.
  const forbiddenDependencies = kindDependencies(kind).filter((dependency) =>
    forbidden.includes(dependency),
  );
  return forbiddenDependencies.length > 0
    ? [{ kind, cause: "dependency", dependencies: forbiddenDependencies }]
    : [];
};
