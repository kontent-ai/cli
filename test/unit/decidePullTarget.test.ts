import { describe, expect, it } from "vitest";
import { decidePullTarget } from "../../src/core/contentModel/target.js";
import { none, some } from "../../src/core/lib/option.js";

const ENV_ID = "11111111-2222-3333-4444-555555555555";
const OTHER_ENV_ID = "99999999-8888-7777-6666-555555555555";

const CONTENT_MODEL_MANIFEST = JSON.stringify({
  format_version: "1.0",
  environment_id: ENV_ID,
  management_api_version: "v2",
  kinds: ["types", "snippets"],
});

const PULL = { envId: ENV_ID, shouldReplaceEnvironment: false };

const CONTENT_MODEL_ENTRIES = ["manifest.json", "environment.json", "types", "snippets"];

describe("decidePullTarget", () => {
  it.each([
    {
      name: "creates a missing folder",
      target: { kind: "missing" },
      expected: { kind: "create" },
    },
    {
      name: "updates an empty folder",
      target: { kind: "folder", entries: [], manifestText: none },
      expected: { kind: "update", heldKinds: [] },
    },
    {
      name: "updates a previous pull's folder",
      target: {
        kind: "folder",
        entries: CONTENT_MODEL_ENTRIES,
        manifestText: some(CONTENT_MODEL_MANIFEST),
      },
      expected: { kind: "update", heldKinds: ["types", "snippets"] },
    },
    {
      name: "updates a previous pull's folder with files someone added to it",
      target: {
        kind: "folder",
        entries: [...CONTENT_MODEL_ENTRIES, "notes.md"],
        manifestText: some(CONTENT_MODEL_MANIFEST),
      },
      expected: { kind: "update", heldKinds: ["types", "snippets"] },
    },
    {
      name: "refuses a folder with other files",
      target: { kind: "folder", entries: ["index.ts", "package.json"], manifestText: none },
      expected: { kind: "refuse", reason: "has-other-files" },
    },
    {
      name: "refuses a repository root (--path .)",
      target: { kind: "folder", entries: [".git", "src", "README.md"], manifestText: none },
      expected: { kind: "refuse", reason: "has-other-files" },
    },
    {
      name: "refuses a web app's public folder with its manifest.json",
      target: {
        kind: "folder",
        entries: ["manifest.json", "favicon.ico"],
        manifestText: some(JSON.stringify({ name: "My App", short_name: "App", icons: [] })),
      },
      expected: { kind: "refuse", reason: "foreign-manifest" },
    },
    {
      name: "refuses a manifest.json missing one of the content model manifest fields",
      target: {
        kind: "folder",
        entries: ["manifest.json"],
        manifestText: some(JSON.stringify({ format_version: "1.0", environment_id: "x" })),
      },
      expected: { kind: "refuse", reason: "foreign-manifest" },
    },
    {
      name: "refuses a manifest.json that isn't JSON",
      target: { kind: "folder", entries: ["manifest.json"], manifestText: some("{ not json") },
      expected: { kind: "refuse", reason: "foreign-manifest" },
    },
  ] as const)("$name", ({ target, expected }) => {
    expect(decidePullTarget(target, PULL)).toEqual(expected);
  });

  describe("one folder, one environment", () => {
    const pulledFrom = (envId: string) => ({
      kind: "folder" as const,
      entries: CONTENT_MODEL_ENTRIES,
      manifestText: some(CONTENT_MODEL_MANIFEST.replace(ENV_ID, envId)),
    });

    it.each([
      {
        name: "updates a folder pulled from the same environment",
        envId: ENV_ID,
        folderEnvId: ENV_ID,
        shouldReplaceEnvironment: false,
        expected: { kind: "update", heldKinds: ["types", "snippets"] },
      },
      {
        name: "matches the environment id whatever the case of its letters",
        folderEnvId: "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE",
        envId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        shouldReplaceEnvironment: false,
        expected: { kind: "update", heldKinds: ["types", "snippets"] },
      },
      {
        name: "stops at a folder pulled from another environment",
        envId: ENV_ID,
        folderEnvId: OTHER_ENV_ID,
        shouldReplaceEnvironment: false,
        expected: { kind: "other-environment", folderEnvId: OTHER_ENV_ID },
      },
      {
        name: "replaces another environment's folder on request, holding none of its kinds",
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
        expected: { kind: "update", heldKinds: ["types", "snippets"] },
      },
    ] as const)("$name", ({ folderEnvId, envId, shouldReplaceEnvironment, expected }) => {
      expect(
        decidePullTarget(pulledFrom(folderEnvId), { envId, shouldReplaceEnvironment }),
      ).toEqual(expected);
    });
  });
});
