import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { EnvironmentModel } from "../../src/core/dataOpsSnapshot/modules/sync/generateSyncModel.js";
import {
  assembleEnvironmentModel,
  type CapturedData,
  referencedIds,
} from "../../src/core/modelSnapshot/environmentModel.js";
import { snapshotFileText } from "../../src/core/modelSnapshot/fileText.js";
import { type SnapshotKind, snapshotKinds } from "../../src/core/modelSnapshot/kinds.js";
import {
  buildMetadata,
  buildMetadataContent,
  metadataFileName,
} from "../../src/core/modelSnapshot/metadata.js";
import {
  buildSnapshotFiles,
  type SnapshotFile,
} from "../../src/core/modelSnapshot/snapshotFiles.js";
import { assertOk } from "../helpers/assertResult.js";

// data-ops 2.8.2 turned the recorded responses in management-api/ into snapshot/; see the README.
const fixtures = join(import.meta.dirname, "../fixtures/snapshotParity");

const readEntities = <T>(folder: string): T => {
  const directory = join(fixtures, "management-api", folder);
  return readdirSync(directory)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => JSON.parse(readFileSync(join(directory, name), "utf8")) as unknown) as T;
};

const capturedKinds: ReadonlyArray<SnapshotKind> = [
  "contentTypes",
  "contentTypeSnippets",
  "taxonomies",
  "collections",
  "languages",
  "workflows",
];

const data: CapturedData = {
  contentTypes: readEntities("types"),
  contentTypeSnippets: readEntities("snippets"),
  taxonomies: readEntities("taxonomies"),
  collections: readEntities("collections"),
  languages: readEntities("languages"),
  workflows: readEntities("workflows"),
};

const expectedFiles = new Map(
  readdirSync(join(fixtures, "snapshot")).map((name) => [
    name,
    readFileSync(join(fixtures, "snapshot", name), "utf8"),
  ]),
);

const built = () => {
  // Like the fixture's run: no assets or items, so guidelines keep the asset ids they point to.
  const result = buildSnapshotFiles(
    assembleEnvironmentModel(data, { assets: [], items: [] }),
    capturedKinds,
  );
  assertOk(result);
  return result.value;
};

const withoutScheduledSteps = (file: SnapshotFile): string =>
  snapshotFileText(
    (JSON.parse(file.text) as ReadonlyArray<Readonly<Record<string, unknown>>>).map(
      ({ scheduled_step: _scheduledStep, ...workflow }) => workflow,
    ),
  );

describe("model snapshot parity with data-ops sync snapshot", () => {
  it("writes the files data-ops writes", () => {
    expect(
      built()
        .files.map(({ name }) => name)
        .sort(),
    ).toEqual([...expectedFiles.keys()].filter((name) => name !== metadataFileName).sort());
  });

  it.each(
    capturedKinds.filter((kind) => kind !== "workflows"),
  )("writes %s byte for byte as data-ops does", (kind) => {
    const file = built().files[capturedKinds.indexOf(kind)];

    expect(file).toBeDefined();
    expect(file?.text).toBe(expectedFiles.get(file?.name ?? ""));
  });

  it("writes workflows byte for byte as data-ops does, apart from their scheduled steps", () => {
    const file = built().files.find(({ name }) => name === "workflows.json");

    expect(file).toBeDefined();
    expect(withoutScheduledSteps(file as SnapshotFile)).toBe(expectedFiles.get("workflows.json"));
  });

  it("keeps each workflow's scheduled step, after its published step and without its id", () => {
    const file = built().files.find(({ name }) => name === "workflows.json");
    const workflows = JSON.parse(file?.text ?? "[]") as ReadonlyArray<Record<string, unknown>>;
    const [source] = data.workflows ?? [];

    expect(workflows).toHaveLength(1);
    expect(Object.keys(workflows[0] ?? {})).toEqual(
      expect.arrayContaining(["published_step", "scheduled_step"]),
    );
    const keys = Object.keys(workflows[0] ?? {});
    expect(keys.indexOf("scheduled_step")).toBe(keys.indexOf("published_step") + 1);
    const { id: _id, ...scheduledStep } = source?.scheduled_step ?? { id: "" };
    expect(workflows[0]?.scheduled_step).toEqual(scheduledStep);
  });

  it("records the environment as data-ops does", () => {
    const expected = JSON.parse(expectedFiles.get(metadataFileName) ?? "{}") as Readonly<
      Record<string, unknown>
    >;
    const metadata = buildMetadata(
      buildMetadataContent(String(expected.generatedFromEnvironmentId), capturedKinds),
      { nowMs: 0, generatedWithVersion: "0.0.0" },
    );

    // generatedAt and generatedWithVersion name the run; formatVersion and entities are format 1.0's.
    const {
      generatedAt: _at,
      generatedWithVersion: _version,
      formatVersion: _format,
      entities: _entities,
      ...rest
    } = metadata;
    const {
      generatedAt: _expectedAt,
      generatedWithVersion: _expectedVersion,
      ...expectedRest
    } = expected;
    expect(rest).toEqual(expectedRest);
  });

  it("warns, as data-ops does, about the assets guidelines point to and the fixture lacks", () => {
    expect(new Set(built().warnings)).toEqual(
      new Set(
        [
          "ec6a56d3-e52b-5f6a-a875-9954877b0aa7",
          "a2fbc6d8-ce78-5a45-bd57-c8c5793b99f3",
          "ee9cb35a-6f95-5dfd-b47b-08408759fb56",
        ].map((id) => `Found asset id "${id}" of a non-existent asset in the rich text.`),
      ),
    );
  });

  it("finds no json_parameters", () => {
    expect(built().jsonParameterCount).toBe(0);
  });
});

// A hand-made environment with what the recorded one lacks; data-ops 2.8.2 wrote snapshot/.
const extraFixtures = join(import.meta.dirname, "../fixtures/snapshotParityExtra");

const extraModel = JSON.parse(
  readFileSync(join(extraFixtures, "environmentModel.json"), "utf8"),
) as EnvironmentModel;

const extraExpectedFiles = new Map(
  readdirSync(join(extraFixtures, "snapshot")).map((name) => [
    name,
    readFileSync(join(extraFixtures, "snapshot", name), "utf8"),
  ]),
);

const builtExtra = () => {
  const result = buildSnapshotFiles(extraModel, snapshotKinds);
  assertOk(result);
  return result.value;
};

describe("model snapshot parity with data-ops sync snapshot, every kind", () => {
  it("writes the files data-ops writes", () => {
    expect(
      builtExtra()
        .files.map(({ name }) => name)
        .sort(),
    ).toEqual([...extraExpectedFiles.keys()].sort());
  });

  it.each(
    snapshotKinds.filter((kind) => kind !== "workflows"),
  )("writes %s byte for byte as data-ops does", (kind) => {
    const file = builtExtra().files[snapshotKinds.indexOf(kind)];

    expect(file).toBeDefined();
    expect(file?.text).toBe(extraExpectedFiles.get(file?.name ?? ""));
  });

  it("writes workflows byte for byte as data-ops does, apart from their scheduled steps", () => {
    const file = builtExtra().files.find(({ name }) => name === "workflows.json");

    expect(file).toBeDefined();
    expect(withoutScheduledSteps(file as SnapshotFile)).toBe(
      extraExpectedFiles.get("workflows.json"),
    );
  });

  it("looks up the assets and items data-ops looks up, deleted ones included", () => {
    const { assetIds, itemIds } = referencedIds({
      contentTypes: extraModel.contentTypes,
      contentTypeSnippets: extraModel.contentTypeSnippets,
      spaces: extraModel.spaces,
    });

    expect(new Set(assetIds)).toEqual(
      new Set(["a55e7000-0000-4000-8000-000000000001", "a55e7000-0000-4000-8000-0000000000dd"]),
    );
    expect(new Set(itemIds)).toEqual(
      new Set(["17e30000-0000-4000-8000-000000000001", "17e30000-0000-4000-8000-0000000000dd"]),
    );
  });

  it("warns about the deleted asset and item, as data-ops does", () => {
    expect(builtExtra().warnings).toEqual([
      "could not find asset with id a55e7000-0000-4000-8000-0000000000dd on element with codename hero",
      "could not find item with id 17e30000-0000-4000-8000-0000000000dd. Skipping it",
      'Found asset id "17e30000-0000-4000-8000-0000000000dd" of a non-existent asset in the rich text.',
    ]);
  });

  it("counts the custom element whose json_parameters hold a value", () => {
    expect(builtExtra().jsonParameterCount).toBe(1);
  });

  it("fails when a space's root item is missing, as data-ops does", () => {
    const result = buildSnapshotFiles({ ...extraModel, items: [] }, snapshotKinds);

    expect(result).toEqual({
      kind: "err",
      error: {
        kind: "conversion-failed",
        message:
          "Cannot find root item { id: 17e30000-0000-4000-8000-000000000001 } for space { codename: website}.",
      },
    });
  });
});
