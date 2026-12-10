import { describe, expect, it } from "vitest";
import { none, some } from "../../src/core/lib/option.js";
import { snapshotFileText } from "../../src/core/modelSnapshot/fileText.js";
import { buildMetadataContent } from "../../src/core/modelSnapshot/metadata.js";
import { planSnapshotWrite } from "../../src/core/modelSnapshot/writePlan.js";

const ENV_ID = "aaaaaaaa-1111-2222-3333-bbbbbbbbbbbb";
const OTHER_ENV_ID = "99999999-8888-7777-6666-555555555555";

const STAMP = { nowMs: Date.parse("2026-12-10T09:00:00.000Z"), generatedWithVersion: "1.5.0" };

const CONTENT = buildMetadataContent(ENV_ID, ["contentTypes", "taxonomies"]);

const metadataText = (
  fields: Readonly<Record<string, unknown>> = {},
  generatedAt = "2026-12-01T08:00:00.000Z",
): string =>
  snapshotFileText({
    formatVersion: "1.0",
    generatedAt,
    generatedWithVersion: "1.4.0",
    generatedFromEnvironmentId: ENV_ID,
    entities: ["contentTypes", "taxonomies"],
    ...fields,
  });

const CURRENT_METADATA = metadataText();
const NEW_METADATA = metadataText({ generatedWithVersion: "1.5.0" }, "2026-12-10T09:00:00.000Z");

const TYPES = { name: "contentTypes.json", text: '[\n  {\n    "codename": "article"\n  }\n]' };
const TAXONOMIES = { name: "taxonomyGroups.json", text: "[]" };
const LANGUAGES = { name: "languages.json", text: "[]" };
const NOTES = { name: "notes.md", text: "# Notes" };

const withCrlf = (text: string): string => text.replaceAll("\n", "\r\n");

const KEPT = { text: CURRENT_METADATA, isChanged: false };
const REWRITTEN = { text: NEW_METADATA, isChanged: true };

describe("planSnapshotWrite", () => {
  it.each([
    {
      name: "writes nothing for an unchanged environment, metadata.json included",
      next: { files: [TYPES, TAXONOMIES], metadata: CONTENT },
      current: { files: [TYPES, TAXONOMIES], metadataText: some(CURRENT_METADATA) },
      expected: { metadata: KEPT, writes: [], deletes: [] },
    },
    {
      name: "writes everything on a first run, metadata.json included",
      next: { files: [TYPES, TAXONOMIES], metadata: CONTENT },
      current: { files: [], metadataText: none },
      expected: { metadata: REWRITTEN, writes: [TYPES, TAXONOMIES], deletes: [] },
    },
    {
      name: "writes a changed file and stamps metadata.json again",
      next: { files: [TYPES, TAXONOMIES], metadata: CONTENT },
      current: {
        files: [{ name: TYPES.name, text: "[]" }, TAXONOMIES],
        metadataText: some(CURRENT_METADATA),
      },
      expected: { metadata: REWRITTEN, writes: [TYPES], deletes: [] },
    },
    {
      name: "deletes the file of a kind no longer captured",
      next: { files: [TYPES, TAXONOMIES], metadata: CONTENT },
      current: {
        files: [TYPES, TAXONOMIES, LANGUAGES],
        metadataText: some(CURRENT_METADATA),
      },
      expected: { metadata: REWRITTEN, writes: [], deletes: [LANGUAGES.name] },
    },
    {
      name: "deletes webSpotlight.json, data-ops' older name for livePreview.json",
      next: { files: [TYPES, TAXONOMIES], metadata: CONTENT },
      current: {
        files: [TYPES, TAXONOMIES, { name: "webSpotlight.json", text: "{}" }],
        metadataText: some(CURRENT_METADATA),
      },
      expected: { metadata: REWRITTEN, writes: [], deletes: ["webSpotlight.json"] },
    },
    {
      name: "never deletes a file that isn't a snapshot file",
      next: { files: [TYPES, TAXONOMIES], metadata: CONTENT },
      current: { files: [TYPES, TAXONOMIES, NOTES], metadataText: some(CURRENT_METADATA) },
      expected: { metadata: KEPT, writes: [], deletes: [] },
    },
    {
      name: "leaves a file checked out with CRLF line endings alone",
      next: { files: [TYPES, TAXONOMIES], metadata: CONTENT },
      current: {
        files: [{ name: TYPES.name, text: withCrlf(TYPES.text) }, TAXONOMIES],
        metadataText: some(withCrlf(CURRENT_METADATA)),
      },
      expected: {
        metadata: { text: withCrlf(CURRENT_METADATA), isChanged: false },
        writes: [],
        deletes: [],
      },
    },
    {
      name: "rewrites metadata.json when the captured kinds change",
      next: {
        files: [TYPES, TAXONOMIES],
        metadata: buildMetadataContent(ENV_ID, ["contentTypes", "taxonomies", "languages"]),
      },
      current: { files: [TYPES, TAXONOMIES], metadataText: some(CURRENT_METADATA) },
      expected: {
        metadata: {
          text: metadataText(
            {
              generatedWithVersion: "1.5.0",
              entities: ["contentTypes", "taxonomies", "languages"],
            },
            "2026-12-10T09:00:00.000Z",
          ),
          isChanged: true,
        },
        writes: [],
        deletes: [],
      },
    },
    {
      name: "rewrites metadata.json for another environment",
      next: {
        files: [TYPES, TAXONOMIES],
        metadata: buildMetadataContent(OTHER_ENV_ID, CONTENT.entities),
      },
      current: { files: [TYPES, TAXONOMIES], metadataText: some(CURRENT_METADATA) },
      expected: {
        metadata: {
          text: metadataText(
            { generatedWithVersion: "1.5.0", generatedFromEnvironmentId: OTHER_ENV_ID },
            "2026-12-10T09:00:00.000Z",
          ),
          isChanged: true,
        },
        writes: [],
        deletes: [],
      },
    },
    {
      name: "rewrites data-ops' metadata.json, which lacks the format 1.0 fields",
      next: { files: [TYPES, TAXONOMIES], metadata: CONTENT },
      current: {
        files: [TYPES, TAXONOMIES],
        metadataText: some(
          snapshotFileText({
            generatedAt: "2026-12-09T11:52:08.993Z",
            generatedWithVersion: "2.8.2",
            generatedFromEnvironmentId: ENV_ID,
          }),
        ),
      },
      expected: { metadata: REWRITTEN, writes: [], deletes: [] },
    },
    {
      name: "rewrites a metadata.json naming the environment in capitals, to lowercase",
      next: { files: [TYPES, TAXONOMIES], metadata: CONTENT },
      current: {
        files: [TYPES, TAXONOMIES],
        metadataText: some(metadataText({ generatedFromEnvironmentId: ENV_ID.toUpperCase() })),
      },
      expected: { metadata: REWRITTEN, writes: [], deletes: [] },
    },
  ] as const)("$name", ({ next, current, expected }) => {
    expect(planSnapshotWrite(next, current, STAMP)).toEqual(expected);
  });
});
