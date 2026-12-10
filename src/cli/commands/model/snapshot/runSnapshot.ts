import { join } from "node:path";
import type { AuthError } from "../../../../core/auth/types.js";
import type { ResolvedEnvId } from "../../../../core/environment/envId.js";
import { mapiBaseUrl } from "../../../../core/kontentUrl/kontentUrl.js";
import { isNone, isSome, none } from "../../../../core/lib/option.js";
import { err, isErr, isOk, map, ok, partition, type Result } from "../../../../core/lib/result.js";
import { type AuthSource, decideMapiCredential } from "../../../../core/mapi/credential.js";
import {
  decideCapturedKinds,
  type LeftOutKind,
} from "../../../../core/modelSnapshot/capturedKinds.js";
import {
  assembleEnvironmentModel,
  type CapturedData,
  referencedIds,
} from "../../../../core/modelSnapshot/environmentModel.js";
import {
  isSnapshotFileName,
  type KindData,
  type SnapshotKind,
  snapshotKinds,
} from "../../../../core/modelSnapshot/kinds.js";
import { buildMetadataContent, metadataFileName } from "../../../../core/modelSnapshot/metadata.js";
import {
  buildSnapshotFiles,
  type SnapshotFile,
  type SnapshotFilesError,
} from "../../../../core/modelSnapshot/snapshotFiles.js";
import {
  decideSnapshotTarget,
  type SnapshotTarget,
} from "../../../../core/modelSnapshot/target.js";
import {
  planSnapshotWrite,
  type SnapshotWritePlan,
} from "../../../../core/modelSnapshot/writePlan.js";
import { mapiToken } from "../../../adapters/auth/mapiToken.js";
import { createSession, type Session } from "../../../adapters/auth/tokenAccess.js";
import { type Clock, systemClock } from "../../../adapters/clock/clock.js";
import type { CliConfigStore } from "../../../adapters/config/cliConfig.js";
import { type Files, files } from "../../../adapters/files/files.js";
import {
  createModelSnapshotApi,
  type KindReads,
  type MapiReadError,
  type ModelSnapshotApi,
} from "../../../adapters/mapi/modelSnapshot.js";
import { cliVersion } from "../../../adapters/telemetry/context.js";
import type { Logger, LogOptions } from "../../../log.js";
import type { CommandDeps } from "../../../types/yargs.js";
import type { CommandOutcome } from "../../shared/commandOutcome.js";
import { emitPassthroughOutput } from "../../shared/passthroughOutput.js";
import { type EnvIdError, resolveEnvId } from "../../shared/resolveEnvId.js";
import { formatSnapshotOutput } from "./formatOutput.js";

export type SnapshotInput = Readonly<{
  path: string;
  shouldReplaceEnvironment: boolean;
  /** Recorded in `metadata.json` as `generatedWithVersion`. */
  cliVersion: string;
  envId?: string | undefined;
  mapiKey?: string | undefined;
  envMapiKey?: string | undefined;
}>;

export type SnapshotEffects = Readonly<{
  logger: Logger;
  config: Pick<CliConfigStore, "read">;
  session: Session;
  clock: Clock;
  mapi: ModelSnapshotApi;
  files: Pick<Files, "entries" | "readText" | "writeText" | "makeDir" | "removeFile">;
}>;

export type SnapshotOutcome = Readonly<{
  /** The text of `metadata.json` after the run. */
  metadata: string;
  env: ResolvedEnvId;
  authSource: AuthSource;
  written: number;
  deleted: number;
  unchanged: number;
  leftOut: ReadonlyArray<LeftOutKind>;
  /** data-ops' warnings, such as a default value pointing to a deleted item. */
  warnings: ReadonlyArray<string>;
  jsonParameterCount: number;
}>;

/** What a failed read was for: a kind, or the assets or items the model points to. */
export type ReadTarget = SnapshotKind | "referenced-assets" | "referenced-items";

export type SnapshotError =
  | EnvIdError
  | Readonly<{ kind: "refused-target"; reason: "has-other-files" | "foreign-metadata" }>
  | Readonly<{ kind: "other-environment"; folderEnvId: string; envId: string }>
  | Readonly<{ kind: "auth-failed"; error: AuthError }>
  | Readonly<{
      kind: "read-failed";
      target: ReadTarget;
      error: MapiReadError;
      authSource: AuthSource;
    }>
  | Readonly<{
      kind: "required-forbidden";
      kinds: ReadonlyArray<SnapshotKind>;
      authSource: AuthSource;
      env: ResolvedEnvId;
    }>
  | Readonly<{ kind: "held-left-out"; leftOut: ReadonlyArray<LeftOutKind>; authSource: AuthSource }>
  | SnapshotFilesError
  | Readonly<{ kind: "files-failed"; message: string }>;

const noFiles: ReadonlyArray<SnapshotFile> = [];

/**
 * Reads the whole content model before it touches the folder, then writes only what changed: an
 * unchanged environment writes nothing, `metadata.json` included.
 */
export const snapshot = async (
  effects: SnapshotEffects,
  input: SnapshotInput,
): Promise<Result<SnapshotOutcome, SnapshotError>> => {
  const env = await resolveEnvId(effects, input.envId);
  if (isErr(env)) {
    return env;
  }

  const target = await readTarget(effects.files, input.path);
  if (isErr(target)) {
    return target;
  }
  const decision = decideSnapshotTarget(target.value, {
    envId: env.value.envId,
    shouldReplaceEnvironment: input.shouldReplaceEnvironment,
  });
  if (decision.kind === "refuse") {
    return err({ kind: "refused-target", reason: decision.reason });
  }
  if (decision.kind === "other-environment") {
    return err({
      kind: "other-environment",
      folderEnvId: decision.folderEnvId,
      envId: env.value.envId,
    });
  }

  const credential = decideMapiCredential({
    headers: [],
    mapiKey: input.mapiKey,
    envMapiKey: input.envMapiKey,
  });
  const authSource = credential.source;
  const token = await mapiToken(credential, effects.session);
  if (isErr(token)) {
    return err({ kind: "auth-failed", error: token.error });
  }
  // Only a request's own Authorization header leaves the token undefined, and there is none here.
  const source = effects.mapi.connect({ token: token.value ?? "", envId: env.value.envId });

  const reads = await source.readKinds();
  const readErrors = snapshotKinds.flatMap((kind) => {
    const read: Result<unknown, MapiReadError> = reads[kind];
    return isErr(read) ? [{ kind, error: read.error }] : [];
  });
  const [failed] = readErrors.filter(({ error }) => !isForbidden(error));
  if (failed !== undefined) {
    return err({ kind: "read-failed", target: failed.kind, error: failed.error, authSource });
  }

  const kinds = decideCapturedKinds(
    readErrors.map(({ kind }) => kind),
    decision.kind === "update" ? decision.heldKinds : [],
  );
  if (kinds.kind === "required-forbidden") {
    return err({ kind: "required-forbidden", kinds: kinds.kinds, authSource, env: env.value });
  }
  if (kinds.kind === "held-left-out") {
    return err({ kind: "held-left-out", leftOut: kinds.leftOut, authSource });
  }

  const data = capturedData(reads, kinds.captured);
  const ids = referencedIds(data);
  const assets = await source.readAssets(ids.assetIds);
  if (isErr(assets)) {
    return err({
      kind: "read-failed",
      target: "referenced-assets",
      error: assets.error,
      authSource,
    });
  }
  const items = await source.readItems(ids.itemIds);
  if (isErr(items)) {
    return err({ kind: "read-failed", target: "referenced-items", error: items.error, authSource });
  }

  const built = buildSnapshotFiles(
    assembleEnvironmentModel(data, { assets: assets.value, items: items.value }),
    kinds.captured,
  );
  if (isErr(built)) {
    return built;
  }

  const current =
    target.value.kind === "missing"
      ? ok(noFiles)
      : await readCurrentFiles(effects.files, input.path, target.value.entries);
  if (isErr(current)) {
    return current;
  }

  const plan = planSnapshotWrite(
    { files: built.value.files, metadata: buildMetadataContent(env.value.envId, kinds.captured) },
    {
      files: current.value,
      metadataText: target.value.kind === "missing" ? none : target.value.metadataText,
    },
    { nowMs: effects.clock.now(), generatedWithVersion: input.cliVersion },
  );
  const applied = await applyPlan(effects.files, input.path, plan);
  if (isErr(applied)) {
    return applied;
  }

  const written = plan.writes.length + (plan.metadata.isChanged ? 1 : 0);
  return ok({
    metadata: plan.metadata.text,
    env: env.value,
    authSource,
    written,
    deleted: plan.deletes.length,
    unchanged: built.value.files.length + 1 - written,
    leftOut: kinds.leftOut,
    warnings: built.value.warnings,
    jsonParameterCount: built.value.jsonParameterCount,
  });
};

type SnapshotArgs = LogOptions &
  Readonly<{
    path: string;
    envId?: string | undefined;
    mapiKey?: string | undefined;
    replaceEnvironment: boolean;
  }>;

export const runSnapshot = async (
  args: SnapshotArgs,
  deps: CommandDeps,
  logger: Logger,
): Promise<CommandOutcome> => {
  const result = await snapshot(
    {
      logger,
      config: deps.config,
      session: createSession(deps.login),
      clock: systemClock,
      mapi: createModelSnapshotApi(mapiBaseUrl(deps.kontentTarget)),
      files,
    },
    {
      path: args.path,
      envId: args.envId,
      mapiKey: args.mapiKey,
      shouldReplaceEnvironment: args.replaceEnvironment,
      cliVersion,
      envMapiKey: process.env.KONTENT_MAPI_KEY,
    },
  );

  return emitPassthroughOutput(formatSnapshotOutput(result, args.path), logger);
};

const readTarget = async (
  fileAccess: SnapshotEffects["files"],
  root: string,
): Promise<Result<SnapshotTarget, SnapshotError>> => {
  const entries = await fileAccess.entries(root);
  if (isErr(entries)) {
    return err({ kind: "files-failed", message: entries.error });
  }
  if (isNone(entries.value)) {
    return ok({ kind: "missing" });
  }

  const metadataText = await fileAccess.readText(join(root, metadataFileName));
  if (isErr(metadataText)) {
    return err({ kind: "files-failed", message: metadataText.error });
  }

  return ok({ kind: "folder", entries: entries.value.value, metadataText: metadataText.value });
};

const isForbidden = (error: MapiReadError): boolean =>
  error.kind === "http" && error.status === 403;

const capturedData = (reads: KindReads, captured: ReadonlyArray<SnapshotKind>): CapturedData => {
  const value = <Kind extends SnapshotKind>(kind: Kind): KindData[Kind] | undefined => {
    const read = reads[kind];
    return captured.includes(kind) && isOk(read) ? read.value : undefined;
  };
  return {
    contentTypes: value("contentTypes"),
    contentTypeSnippets: value("contentTypeSnippets"),
    taxonomies: value("taxonomies"),
    collections: value("collections"),
    assetFolders: value("assetFolders"),
    spaces: value("spaces"),
    languages: value("languages"),
    livePreview: value("livePreview"),
    workflows: value("workflows"),
  };
};

const readCurrentFiles = async (
  fileAccess: SnapshotEffects["files"],
  root: string,
  entries: ReadonlyArray<string>,
): Promise<Result<ReadonlyArray<SnapshotFile>, SnapshotError>> => {
  const texts = partition(
    await Promise.all(
      entries
        .filter(isSnapshotFileName)
        .map(async (name) =>
          map(await fileAccess.readText(join(root, name)), (text) => ({ name, text })),
        ),
    ),
  );
  const [readError] = texts.errors;
  if (readError !== undefined) {
    return err({ kind: "files-failed", message: readError });
  }

  return ok(
    texts.values.flatMap(
      ({ name, text }): ReadonlyArray<SnapshotFile> =>
        isSome(text) ? [{ name, text: text.value }] : [],
    ),
  );
};

const applyPlan = async (
  fileAccess: SnapshotEffects["files"],
  root: string,
  plan: SnapshotWritePlan,
): Promise<Result<void, SnapshotError>> => {
  if (plan.metadata.isChanged) {
    const madeRoot = await fileAccess.makeDir(root);
    const wroteMetadata = isErr(madeRoot)
      ? madeRoot
      : await fileAccess.writeText(join(root, metadataFileName), plan.metadata.text);
    if (isErr(wroteMetadata)) {
      return err({ kind: "files-failed", message: wroteMetadata.error });
    }
  }

  const changed = partition(
    await Promise.all([
      ...plan.writes.map(async (file) => fileAccess.writeText(join(root, file.name), file.text)),
      ...plan.deletes.map(async (name) => fileAccess.removeFile(join(root, name))),
    ]),
  );
  const [changeError] = changed.errors;
  if (changeError !== undefined) {
    return err({ kind: "files-failed", message: changeError });
  }

  return ok(undefined);
};
