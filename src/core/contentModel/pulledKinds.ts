import type { FetchedKind } from "./contentModelFiles.js";
import type { ContentModelKind } from "./kinds.js";

/** What the Management API gave for one kind: its entities, or a 403. */
export type KindRead =
  | Readonly<{ kind: "read"; fetched: FetchedKind }>
  | Readonly<{ kind: "forbidden"; contentModelKind: ContentModelKind }>;

export type PulledKindsDecision =
  | Readonly<{
      kind: "pull";
      fetched: ReadonlyArray<FetchedKind>;
      leftOutKindNames: ReadonlyArray<string>;
    }>
  | Readonly<{ kind: "forbidden"; reason: "required" | "held"; kindNames: ReadonlyArray<string> }>;

/**
 * A required kind the credential can't read fails the pull. A best-effort one is left out,
 * unless the folder already holds it: leaving it out would delete its files, and a pull never
 * deletes what it couldn't read.
 */
export const decidePulledKinds = (
  reads: ReadonlyArray<KindRead>,
  heldKinds: ReadonlyArray<string>,
): PulledKindsDecision => {
  const forbidden = reads.flatMap((read) =>
    read.kind === "forbidden" ? [read.contentModelKind] : [],
  );

  const forbiddenRequired = forbidden.filter((kind) => kind.isRequired);
  if (forbiddenRequired.length > 0) {
    return {
      kind: "forbidden",
      reason: "required",
      kindNames: forbiddenRequired.map(({ name }) => name),
    };
  }

  const forbiddenHeld = forbidden.filter((kind) => heldKinds.includes(kind.name));
  if (forbiddenHeld.length > 0) {
    return { kind: "forbidden", reason: "held", kindNames: forbiddenHeld.map(({ name }) => name) };
  }

  return {
    kind: "pull",
    fetched: reads.flatMap((read) => (read.kind === "read" ? [read.fetched] : [])),
    leftOutKindNames: forbidden.map(({ name }) => name),
  };
};
