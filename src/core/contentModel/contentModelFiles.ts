import type { JsonObject } from "@kontent-ai/core-sdk";
import { combine, map, mapErr, type Result } from "../lib/result.js";
import { contentModelFileText } from "./fileText.js";
import { withoutJsonParameters } from "./jsonParameters.js";
import type { ContentModelKind } from "./kinds.js";
import { entityFilePath } from "./layout.js";
import { buildContentModelManifest } from "./manifest.js";
import type { ContentModelFile, ContentModelFiles } from "./writePlan.js";

export type FetchedKind = Readonly<{ kind: ContentModelKind; entities: ReadonlyArray<JsonObject> }>;

export type ContentModelFilesError = Readonly<{
  kind: "no-safe-name";
  kindNames: ReadonlyArray<string>;
}>;

export type BuiltContentModel = ContentModelFiles<string> &
  Readonly<{
    /** Custom elements whose `json_parameters` held a value and was left out. */
    omittedJsonParameters: number;
  }>;

/**
 * Every file of a content model folder holding these entities, as text, with its manifest
 * listing these kinds. No file holds a custom element's `json_parameters`.
 */
export const buildContentModelFiles = (
  environmentId: string,
  fetched: ReadonlyArray<FetchedKind>,
): Result<BuiltContentModel, ContentModelFilesError> => {
  const trimmed = fetched.flatMap(({ kind, entities }) =>
    entities.map((entity) => ({ kind, ...withoutJsonParameters(entity) })),
  );

  return map(
    mapErr(
      combine(trimmed.map(({ kind, entity }) => toContentModelFile(kind, entity))),
      (kindNames): ContentModelFilesError => ({
        kind: "no-safe-name",
        kindNames: [...new Set(kindNames)],
      }),
    ),
    (files) => ({
      manifest: contentModelFileText(
        buildContentModelManifest(
          environmentId,
          fetched.map(({ kind }) => kind.name),
        ),
      ),
      files,
      omittedJsonParameters: trimmed.reduce((sum, { omittedCount }) => sum + omittedCount, 0),
    }),
  );
};

const toContentModelFile = (
  kind: ContentModelKind,
  entity: JsonObject,
): Result<ContentModelFile, string> =>
  mapErr(
    map(entityFilePath(kind.storedIn, entity), (path) => ({
      path,
      text: contentModelFileText(entity),
    })),
    () => kind.name,
  );
