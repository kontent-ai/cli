import { describe, expect, it } from "vitest";
import { none, some } from "../../src/core/lib/option.js";
import { decideSnapshotTarget } from "../../src/core/modelSnapshot/target.js";

const ENV_ID = "11111111-2222-3333-4444-555555555555";
const OTHER_ENV_ID = "99999999-8888-7777-6666-555555555555";

const SNAPSHOT_METADATA = JSON.stringify({
  formatVersion: "1.0",
  generatedAt: "2026-12-10T08:00:00.000Z",
  generatedWithVersion: "1.4.0",
  generatedFromEnvironmentId: ENV_ID,
  entities: ["contentTypes", "contentTypeSnippets", "taxonomies"],
});

// What data-ops 2.8 writes: no formatVersion and no entities.
const DATA_OPS_METADATA = JSON.stringify({
  generatedAt: "2026-12-09T11:52:08.993Z",
  generatedWithVersion: "2.8.2",
  generatedFromEnvironmentId: ENV_ID,
});

const SNAPSHOT_ENTRIES = [
  "metadata.json",
  "contentTypes.json",
  "contentTypeSnippets.json",
  "taxonomyGroups.json",
];

const REQUEST = { envId: ENV_ID, shouldReplaceEnvironment: false };

describe("decideSnapshotTarget", () => {
  it.each([
    {
      name: "creates a missing folder",
      target: { kind: "missing" },
      expected: { kind: "create" },
    },
    {
      name: "updates an empty folder",
      target: { kind: "folder", entries: [], metadataText: none },
      expected: { kind: "update", heldKinds: [] },
    },
    {
      name: "updates a previous snapshot, holding the kinds its metadata lists",
      target: { kind: "folder", entries: SNAPSHOT_ENTRIES, metadataText: some(SNAPSHOT_METADATA) },
      expected: {
        kind: "update",
        heldKinds: ["contentTypes", "contentTypeSnippets", "taxonomies"],
      },
    },
    {
      name: "updates a previous snapshot with files someone added to it",
      target: {
        kind: "folder",
        entries: [...SNAPSHOT_ENTRIES, "notes.md"],
        metadataText: some(SNAPSHOT_METADATA),
      },
      expected: {
        kind: "update",
        heldKinds: ["contentTypes", "contentTypeSnippets", "taxonomies"],
      },
    },
    {
      name: "updates a data-ops snapshot, holding the kinds that have a file",
      target: {
        kind: "folder",
        entries: [...SNAPSHOT_ENTRIES, "collections.json", "webSpotlight.json"],
        metadataText: some(DATA_OPS_METADATA),
      },
      expected: {
        kind: "update",
        heldKinds: [
          "contentTypes",
          "contentTypeSnippets",
          "taxonomies",
          "collections",
          "livePreview",
        ],
      },
    },
    {
      name: "refuses a folder with other files",
      target: { kind: "folder", entries: ["index.ts", "package.json"], metadataText: none },
      expected: { kind: "refuse", reason: "has-other-files" },
    },
    {
      name: "refuses a repository root (--path .)",
      target: { kind: "folder", entries: [".git", "src", "README.md"], metadataText: none },
      expected: { kind: "refuse", reason: "has-other-files" },
    },
    {
      name: "refuses snapshot files without their metadata.json",
      target: { kind: "folder", entries: ["contentTypes.json"], metadataText: none },
      expected: { kind: "refuse", reason: "has-other-files" },
    },
    {
      name: "refuses another tool's metadata.json",
      target: {
        kind: "folder",
        entries: ["metadata.json", "index.html"],
        metadataText: some(JSON.stringify({ name: "My App", version: "1.0.0" })),
      },
      expected: { kind: "refuse", reason: "foreign-metadata" },
    },
    {
      name: "refuses a metadata.json whose environment isn't a Guid",
      target: {
        kind: "folder",
        entries: ["metadata.json"],
        metadataText: some(JSON.stringify({ generatedFromEnvironmentId: "production" })),
      },
      expected: { kind: "refuse", reason: "foreign-metadata" },
    },
    {
      name: "refuses a metadata.json that isn't JSON",
      target: { kind: "folder", entries: ["metadata.json"], metadataText: some("{ not json") },
      expected: { kind: "refuse", reason: "foreign-metadata" },
    },
  ] as const)("$name", ({ target, expected }) => {
    expect(decideSnapshotTarget(target, REQUEST)).toEqual(expected);
  });

  describe("one folder, one environment", () => {
    const snapshotOf = (envId: string) => ({
      kind: "folder" as const,
      entries: SNAPSHOT_ENTRIES,
      metadataText: some(SNAPSHOT_METADATA.replace(ENV_ID, envId)),
    });

    it.each([
      {
        name: "updates a snapshot of the same environment",
        envId: ENV_ID,
        folderEnvId: ENV_ID,
        shouldReplaceEnvironment: false,
        expected: {
          kind: "update",
          heldKinds: ["contentTypes", "contentTypeSnippets", "taxonomies"],
        },
      },
      {
        name: "matches the environment id whatever the case of its letters",
        folderEnvId: "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE",
        envId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        shouldReplaceEnvironment: false,
        expected: {
          kind: "update",
          heldKinds: ["contentTypes", "contentTypeSnippets", "taxonomies"],
        },
      },
      {
        name: "stops at a snapshot of another environment",
        envId: ENV_ID,
        folderEnvId: OTHER_ENV_ID,
        shouldReplaceEnvironment: false,
        expected: { kind: "other-environment", folderEnvId: OTHER_ENV_ID },
      },
      {
        name: "replaces another environment's snapshot on request, holding none of its kinds",
        envId: ENV_ID,
        folderEnvId: OTHER_ENV_ID,
        shouldReplaceEnvironment: true,
        expected: { kind: "update", heldKinds: [] },
      },
      {
        name: "ignores the request to replace when the environment is the same",
        envId: ENV_ID,
        folderEnvId: ENV_ID,
        shouldReplaceEnvironment: true,
        expected: {
          kind: "update",
          heldKinds: ["contentTypes", "contentTypeSnippets", "taxonomies"],
        },
      },
    ] as const)("$name", ({ folderEnvId, envId, shouldReplaceEnvironment, expected }) => {
      expect(
        decideSnapshotTarget(snapshotOf(folderEnvId), { envId, shouldReplaceEnvironment }),
      ).toEqual(expected);
    });
  });
});
