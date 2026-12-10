import type { WorkflowContracts } from "@kontent-ai/management-sdk";
import {
  type EnvironmentModel,
  transformSyncModel,
} from "../dataOpsSnapshot/modules/sync/generateSyncModel.js";
import type { FileContentModel } from "../dataOpsSnapshot/modules/sync/types/fileContentModel.js";
import type { WorkflowSyncModel } from "../dataOpsSnapshot/modules/sync/types/syncModel.js";
import { errorMessage } from "../lib/error.js";
import { fromThrowable, isErr, ok, type Result } from "../lib/result.js";
import { snapshotFileText } from "./fileText.js";
import { kindFileName, type SnapshotKind } from "./kinds.js";

export type SnapshotFile = Readonly<{ name: string; text: string }>;

export type BuiltSnapshotFiles = Readonly<{
  /** One file per captured kind, in the order of `snapshotKinds`. */
  files: ReadonlyArray<SnapshotFile>;
  /** data-ops' warnings, such as a default value pointing to a deleted item. */
  warnings: ReadonlyArray<string>;
  /** Custom elements whose `json_parameters` hold a value. */
  jsonParameterCount: number;
}>;

export type SnapshotFilesError = Readonly<{ kind: "conversion-failed"; message: string }>;

/**
 * The files of the captured kinds, converted by data-ops' own code. The CLI adds only what
 * format 1.0 has and data-ops 2.8 drops: each workflow's scheduled step.
 */
export const buildSnapshotFiles = (
  model: EnvironmentModel,
  captured: ReadonlyArray<SnapshotKind>,
): Result<BuiltSnapshotFiles, SnapshotFilesError> => {
  const warnings: string[] = [];
  const converted = fromThrowable(
    () => transformSyncModel(model, { onWarning: (message) => warnings.push(message) }),
    (cause): SnapshotFilesError => ({ kind: "conversion-failed", message: errorMessage(cause) }),
  );
  if (isErr(converted)) {
    return converted;
  }

  const content: Readonly<Record<SnapshotKind, unknown>> = {
    ...converted.value,
    workflows: withScheduledSteps(converted.value.workflows, model.workflows),
  };
  return ok({
    files: captured.map((kind) => ({
      name: kindFileName(kind),
      text: snapshotFileText(content[kind]),
    })),
    warnings,
    jsonParameterCount: countJsonParameters(converted.value),
  });
};

// data-ops converts workflows one to one, in order, so the source of a converted workflow sits
// at the same index.
const withScheduledSteps = (
  converted: ReadonlyArray<WorkflowSyncModel>,
  sources: ReadonlyArray<WorkflowContracts.IWorkflowContract>,
): ReadonlyArray<object> =>
  converted.map((workflow, index) => {
    const scheduledStep = sources[index]?.scheduled_step;
    return scheduledStep === undefined ? workflow : insertScheduledStep(workflow, scheduledStep);
  });

/** After the published step, where the Management API puts it, and without its id like every other step. */
const insertScheduledStep = (
  workflow: WorkflowSyncModel,
  scheduledStep: object,
): Readonly<Record<string, unknown>> =>
  Object.fromEntries(
    Object.entries(workflow).flatMap(([key, value]: [string, unknown]) =>
      key === "published_step"
        ? [
            [key, value],
            ["scheduled_step", withoutId(scheduledStep)],
          ]
        : [[key, value]],
    ),
  );

const withoutId = (step: object): Readonly<Record<string, unknown>> =>
  Object.fromEntries(Object.entries(step).filter(([key]) => key !== "id"));

const countJsonParameters = (content: FileContentModel): number =>
  [
    ...content.contentTypes.flatMap((type) => type.elements),
    ...content.contentTypeSnippets.flatMap((snippet) => snippet.elements),
  ].filter(hasJsonParameters).length;

const hasJsonParameters = (element: Readonly<{ type: string }>): boolean =>
  element.type === "custom" &&
  "json_parameters" in element &&
  typeof element.json_parameters === "string" &&
  element.json_parameters !== "";
