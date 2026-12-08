import { describe, expect, it } from "vitest";
import type { FetchedKind } from "../../src/core/contentModel/contentModelFiles.js";
import { type ContentModelKind, contentModelKinds } from "../../src/core/contentModel/kinds.js";
import { decidePulledKinds, type KindRead } from "../../src/core/contentModel/pulledKinds.js";

const kind = (name: string): ContentModelKind => {
  const found = contentModelKinds.find((k) => k.name === name);
  if (found === undefined) {
    throw new Error(`no kind ${name}`);
  }
  return found;
};

const fetched = (name: string): FetchedKind => ({ kind: kind(name), entities: [] });

/** Every kind read, except the ones the credential can't read. */
const readsWith = (forbidden: ReadonlyArray<string>): ReadonlyArray<KindRead> =>
  contentModelKinds.map((k) =>
    forbidden.includes(k.name)
      ? { kind: "forbidden", contentModelKind: k }
      : { kind: "read", fetched: fetched(k.name) },
  );

const fetchedExcept = (names: ReadonlyArray<string>) =>
  contentModelKinds.filter((k) => !names.includes(k.name)).map((k) => fetched(k.name));

const ALL_KINDS = contentModelKinds.map(({ name }) => name);

describe("decidePulledKinds", () => {
  it.each([
    {
      name: "pulls every kind when all can be read",
      forbidden: [],
      heldKinds: ALL_KINDS,
      expected: { kind: "pull", fetched: fetchedExcept([]), leftOutKindNames: [] },
    },
    {
      name: "leaves a best-effort kind out of a new folder",
      forbidden: ["workflows"],
      heldKinds: [],
      expected: {
        kind: "pull",
        fetched: fetchedExcept(["workflows"]),
        leftOutKindNames: ["workflows"],
      },
    },
    {
      name: "leaves a best-effort kind out of a folder that doesn't hold it",
      forbidden: ["workflows", "environment"],
      heldKinds: ["types", "snippets", "taxonomies"],
      expected: {
        kind: "pull",
        fetched: fetchedExcept(["workflows", "environment"]),
        leftOutKindNames: ["environment", "workflows"],
      },
    },
    {
      name: "fails on a best-effort kind the folder holds",
      forbidden: ["taxonomies", "workflows"],
      heldKinds: ["types", "snippets", "workflows"],
      expected: { kind: "forbidden", reason: "held", kindNames: ["workflows"] },
    },
    {
      name: "fails on a required kind, even in a new folder",
      forbidden: ["types"],
      heldKinds: [],
      expected: { kind: "forbidden", reason: "required", kindNames: ["types"] },
    },
    {
      name: "names the required kinds first when held kinds are forbidden too",
      forbidden: ["types", "snippets", "workflows"],
      heldKinds: ALL_KINDS,
      expected: { kind: "forbidden", reason: "required", kindNames: ["types", "snippets"] },
    },
  ] as const)("$name", ({ forbidden, heldKinds, expected }) => {
    expect(decidePulledKinds(readsWith(forbidden), heldKinds)).toEqual(expected);
  });
});
