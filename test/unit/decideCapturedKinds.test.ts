import { describe, expect, it } from "vitest";
import { decideCapturedKinds } from "../../src/core/modelSnapshot/capturedKinds.js";
import { type SnapshotKind, snapshotKinds } from "../../src/core/modelSnapshot/kinds.js";

const capturedExcept = (kinds: ReadonlyArray<SnapshotKind>): ReadonlyArray<SnapshotKind> =>
  snapshotKinds.filter((kind) => !kinds.includes(kind));

describe("decideCapturedKinds", () => {
  it.each([
    {
      name: "captures every kind when all can be read",
      forbidden: [],
      heldKinds: snapshotKinds,
      expected: { kind: "capture", captured: snapshotKinds, leftOut: [] },
    },
    {
      name: "leaves a best-effort kind out of a new folder",
      forbidden: ["languages"],
      heldKinds: [],
      expected: {
        kind: "capture",
        captured: capturedExcept(["languages"]),
        leftOut: [{ kind: "languages", cause: "forbidden" }],
      },
    },
    {
      name: "leaves out the kinds that refer to a refused one: collections take spaces and workflows",
      forbidden: ["collections"],
      heldKinds: [],
      expected: {
        kind: "capture",
        captured: capturedExcept(["collections", "spaces", "workflows"]),
        leftOut: [
          { kind: "collections", cause: "forbidden" },
          { kind: "spaces", cause: "dependency", dependencies: ["collections"] },
          { kind: "workflows", cause: "dependency", dependencies: ["collections"] },
        ],
      },
    },
    {
      name: "names a refused kind once, even when another refused kind refers to it",
      forbidden: ["collections", "spaces"],
      heldKinds: [],
      expected: {
        kind: "capture",
        captured: capturedExcept(["collections", "spaces", "workflows"]),
        leftOut: [
          { kind: "collections", cause: "forbidden" },
          { kind: "spaces", cause: "forbidden" },
          { kind: "workflows", cause: "dependency", dependencies: ["collections"] },
        ],
      },
    },
    {
      name: "leaves a best-effort kind out of a folder that doesn't hold it",
      forbidden: ["assetFolders", "livePreview"],
      heldKinds: ["contentTypes", "contentTypeSnippets", "taxonomies"],
      expected: {
        kind: "capture",
        captured: capturedExcept(["assetFolders", "livePreview"]),
        leftOut: [
          { kind: "assetFolders", cause: "forbidden" },
          { kind: "livePreview", cause: "forbidden" },
        ],
      },
    },
    {
      name: "fails on a best-effort kind the folder holds",
      forbidden: ["languages", "workflows"],
      heldKinds: ["contentTypes", "contentTypeSnippets", "taxonomies", "workflows"],
      expected: { kind: "held-left-out", leftOut: [{ kind: "workflows", cause: "forbidden" }] },
    },
    {
      name: "fails on a kind the folder holds that a refused kind takes with it",
      forbidden: ["collections"],
      heldKinds: ["contentTypes", "contentTypeSnippets", "taxonomies", "spaces"],
      expected: {
        kind: "held-left-out",
        leftOut: [{ kind: "spaces", cause: "dependency", dependencies: ["collections"] }],
      },
    },
    {
      name: "fails on a required kind, even in a new folder",
      forbidden: ["contentTypes"],
      heldKinds: [],
      expected: { kind: "required-forbidden", kinds: ["contentTypes"] },
    },
    {
      name: "names only the required kinds when held kinds are refused too",
      forbidden: ["contentTypes", "taxonomies", "workflows"],
      heldKinds: snapshotKinds,
      expected: { kind: "required-forbidden", kinds: ["contentTypes", "taxonomies"] },
    },
  ] as const)("$name", ({ forbidden, heldKinds, expected }) => {
    expect(decideCapturedKinds(forbidden, heldKinds)).toEqual(expected);
  });
});
