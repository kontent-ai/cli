import { describe, expect, it } from "vitest";
import { none, some } from "../../src/core/lib/option.js";
import {
  buildMetadata,
  buildMetadataContent,
  parseExistingMetadata,
} from "../../src/core/modelSnapshot/metadata.js";

const ENV_ID = "11111111-2222-3333-4444-555555555555";

describe("buildMetadata", () => {
  it("writes format 1.0 with data-ops' fields, the environment id in lowercase", () => {
    const metadata = buildMetadata(
      buildMetadataContent("AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE", ["contentTypes", "workflows"]),
      { nowMs: Date.parse("2026-12-10T09:00:00.000Z"), generatedWithVersion: "1.5.0" },
    );

    expect(Object.entries(metadata)).toEqual([
      ["formatVersion", "1.0"],
      ["generatedAt", "2026-12-10T09:00:00.000Z"],
      ["generatedWithVersion", "1.5.0"],
      ["generatedFromEnvironmentId", "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"],
      ["entities", ["contentTypes", "workflows"]],
    ]);
  });
});

describe("parseExistingMetadata", () => {
  it.each([
    {
      name: "reads the CLI's metadata.json",
      text: JSON.stringify({
        formatVersion: "1.0",
        generatedAt: "2026-12-10T09:00:00.000Z",
        generatedWithVersion: "1.5.0",
        generatedFromEnvironmentId: ENV_ID,
        entities: ["contentTypes"],
      }),
      expected: some({
        formatVersion: some("1.0"),
        generatedFromEnvironmentId: ENV_ID,
        entities: some(["contentTypes"]),
      }),
    },
    {
      name: "reads data-ops' metadata.json, which has no formatVersion or entities",
      text: JSON.stringify({
        generatedAt: "2026-12-09T11:52:08.993Z",
        generatedWithVersion: "2.8.2",
        generatedFromEnvironmentId: ENV_ID,
      }),
      expected: some({
        formatVersion: none,
        generatedFromEnvironmentId: ENV_ID,
        entities: none,
      }),
    },
    {
      name: "ignores fields it doesn't know",
      text: JSON.stringify({ generatedFromEnvironmentId: ENV_ID, comment: "hand-edited" }),
      expected: some({ formatVersion: none, generatedFromEnvironmentId: ENV_ID, entities: none }),
    },
    {
      name: "rejects another tool's metadata.json",
      text: JSON.stringify({ name: "My App" }),
      expected: none,
    },
    {
      name: "rejects an environment id that isn't a Guid",
      text: JSON.stringify({ generatedFromEnvironmentId: "production" }),
      expected: none,
    },
    {
      name: "rejects entities that aren't a list of names",
      text: JSON.stringify({ generatedFromEnvironmentId: ENV_ID, entities: "contentTypes" }),
      expected: none,
    },
    {
      name: "rejects text that isn't JSON",
      text: "{ not json",
      expected: none,
    },
  ] as const)("$name", ({ text, expected }) => {
    expect(parseExistingMetadata(text)).toEqual(expected);
  });
});
