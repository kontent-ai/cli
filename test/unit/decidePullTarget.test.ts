import { describe, expect, it } from "vitest";
import { decidePullTarget } from "../../src/core/contentModel/target.js";
import { none, some } from "../../src/core/lib/option.js";

const CONTENT_MODEL_MANIFEST = JSON.stringify({
  format_version: "1.0",
  environment_id: "11111111-2222-3333-4444-555555555555",
  management_api_version: "v2",
  kinds: ["types", "snippets"],
});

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
      expected: { kind: "update" },
    },
    {
      name: "updates a previous pull's folder",
      target: {
        kind: "folder",
        entries: CONTENT_MODEL_ENTRIES,
        manifestText: some(CONTENT_MODEL_MANIFEST),
      },
      expected: { kind: "update" },
    },
    {
      name: "updates a previous pull's folder with files someone added to it",
      target: {
        kind: "folder",
        entries: [...CONTENT_MODEL_ENTRIES, "notes.md"],
        manifestText: some(CONTENT_MODEL_MANIFEST),
      },
      expected: { kind: "update" },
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
    expect(decidePullTarget(target)).toEqual(expected);
  });
});
