import { match } from "ts-pattern";
import { isSessionRejected } from "../../../../core/auth/session.js";
import type { ResolvedEnvId } from "../../../../core/environment/envId.js";
import { isErr, type Result } from "../../../../core/lib/result.js";
import type { AuthSource } from "../../../../core/mapi/credential.js";
import type { LeftOutKind } from "../../../../core/modelSnapshot/capturedKinds.js";
import {
  createAuthFailureOutcome,
  createFailureOutcome,
  createLoginAwareFailureOutcome,
} from "../../shared/commandOutcome.js";
import { formatAuthError } from "../../shared/formatAuthError.js";
import {
  failedOutput,
  MISSING_ENV_ID_OUTPUT,
  type PassthroughOutput,
  type StderrLine,
} from "../../shared/passthroughOutput.js";
import { sessionExpiredMessage } from "../../shared/sessionExpired.js";
import type { ReadTarget, SnapshotError, SnapshotOutcome } from "./runSnapshot.js";

/** `metadata.json` goes to stdout; what happened to the folder goes to stderr. */
export const formatSnapshotOutput = (
  result: Result<SnapshotOutcome, SnapshotError>,
  path: string,
): PassthroughOutput =>
  isErr(result)
    ? formatErrorOutput(result.error, path)
    : {
        stdout: `${result.value.metadata}\n`,
        stderr: [
          { level: "info", text: formatSummary(result.value, path) },
          // data-ops may warn about the same asset or item more than once.
          ...[...new Set(result.value.warnings)].map(
            (text): StderrLine => ({ level: "warning", text }),
          ),
          ...formatLeftOutKinds(result.value.leftOut),
          ...(result.value.jsonParameterCount === 0
            ? []
            : [
                {
                  level: "info" as const,
                  text: formatJsonParameters(result.value.jsonParameterCount),
                },
              ]),
        ],
        outcome: { status: "success", properties: { "auth-source": result.value.authSource } },
      };

const formatSummary = (outcome: SnapshotOutcome, path: string): string =>
  outcome.written === 0 && outcome.deleted === 0
    ? `The snapshot of environment ${outcome.env.envId} in ${path} is up to date.`
    : `Took a snapshot of environment ${outcome.env.envId} in ${path}: ${outcome.written} written, ${outcome.deleted} deleted, ${outcome.unchanged} unchanged.`;

const formatLeftOutKinds = (leftOut: ReadonlyArray<LeftOutKind>): ReadonlyArray<StderrLine> =>
  leftOut.length === 0
    ? []
    : [
        ...leftOut.map((entry): StderrLine => ({ level: "warning", text: formatLeftOut(entry) })),
        {
          level: "warning",
          text: `Don't sync ${leftOut.map(({ kind }) => kind).join(", ")} from this snapshot: data-ops sync reads a kind without a file as empty and would remove its entities from the target environment.`,
        },
      ];

const formatLeftOut = (entry: LeftOutKind): string =>
  match(entry)
    .with(
      { cause: "forbidden" },
      ({ kind }) => `Left out ${kind}: this credential can't read it (HTTP 403).`,
    )
    .with(
      { cause: "dependency" },
      ({ kind, dependencies }) =>
        `Left out ${kind}: it refers to ${dependencies.join(", ")}, which this credential can't read (HTTP 403).`,
    )
    .exhaustive();

const formatJsonParameters = (count: number): string =>
  `${count} custom ${count === 1 ? "element keeps its" : "elements keep their"} json_parameters in the snapshot. Kontent.ai's docs say never to store API keys or other sensitive data there.`;

const formatErrorOutput = (error: SnapshotError, path: string): PassthroughOutput =>
  match(error)
    .returnType<PassthroughOutput>()
    .with({ kind: "missing-env-id" }, () => MISSING_ENV_ID_OUTPUT)
    .with({ kind: "config-unreadable" }, (e) =>
      failedOutput(e.message, createFailureOutcome(e.kind)),
    )
    .with({ kind: "refused-target" }, ({ reason }) =>
      failedOutput(
        reason === "foreign-metadata"
          ? `${path} has a metadata.json that isn't a snapshot's, so nothing was written. Pass --path with a new folder, an empty one, or a previous snapshot.`
          : `${path} holds other files and isn't a snapshot, so nothing was written. Pass --path with a new folder, an empty one, or a previous snapshot.`,
        createFailureOutcome(`refused-target:${reason}`),
      ),
    )
    .with({ kind: "other-environment" }, ({ folderEnvId, envId }) =>
      failedOutput(
        `${path} holds a snapshot of environment ${folderEnvId}, not ${envId}, so nothing was written. Pass --replaceEnvironment to replace it, or --path with another folder.`,
        createFailureOutcome("other-environment"),
      ),
    )
    .with({ kind: "auth-failed" }, ({ error: authError }) =>
      failedOutput(
        authError.kind === "not-logged-in"
          ? "No Management API credential found. Run `kontent login`, or pass --mapiKey <key>, or set KONTENT_MAPI_KEY."
          : formatAuthError(authError),
        createAuthFailureOutcome(authError),
      ),
    )
    .with({ kind: "read-failed", error: { kind: "transport" } }, ({ target, error, authSource }) =>
      failedOutput(
        `Couldn't read ${describeReadTarget(target)}, so nothing was written: ${error.message}`,
        createFailureOutcome("transport", { "auth-source": authSource }),
      ),
    )
    .with({ kind: "read-failed", error: { kind: "http" } }, ({ target, error, authSource }) =>
      failedOutput(
        [
          `The Management API answered HTTP ${error.status} for ${describeReadTarget(target)}, so nothing was written.`,
          ...(error.status === 401 ? [formatCredentialHint(authSource)] : []),
          ...(error.status === 403 ? [referencedEntitiesHint] : []),
        ].join("\n"),
        createLoginAwareFailureOutcome({
          isLoginRequired: isSessionRejected({
            status: error.status,
            isLoginToken: authSource === "login",
          }),
          errorCode: `http-${error.status}`,
          properties: { "auth-source": authSource },
        }),
      ),
    )
    .with({ kind: "required-forbidden" }, ({ kinds, authSource, env }) =>
      failedOutput(
        [
          `The Management API answered HTTP 403 for ${kinds.join(", ")}, so nothing was written: every snapshot holds contentTypes, contentTypeSnippets and taxonomies.`,
          ...formatStoredEnvironmentHint(env),
        ].join("\n"),
        createFailureOutcome("forbidden:required", { "auth-source": authSource }),
      ),
    )
    .with({ kind: "held-left-out" }, ({ leftOut, authSource }) => {
      const kinds = leftOut.map(({ kind }) => kind).join(", ");
      return failedOutput(
        [
          ...leftOut.map(formatLeftOut),
          `${path} already holds ${kinds}, so nothing was written: a snapshot never deletes what it couldn't read. Use a credential that can read them, or pass --path with a new folder.`,
        ].join("\n"),
        createFailureOutcome("forbidden:held", { "auth-source": authSource }),
      );
    })
    .with({ kind: "conversion-failed" }, ({ message }) =>
      failedOutput(
        `Couldn't convert the content model, so nothing was written: ${message}`,
        createFailureOutcome("conversion-failed"),
      ),
    )
    .with({ kind: "files-failed" }, ({ message }) =>
      failedOutput(`Couldn't update ${path}: ${message}`, createFailureOutcome("files-failed")),
    )
    .exhaustive();

const describeReadTarget = (target: ReadTarget): string =>
  match(target)
    .with("referenced-assets", () => "an asset the content model points to")
    .with("referenced-items", () => "a content item the content model points to")
    .otherwise((kind) => kind);

const referencedEntitiesHint =
  "Default values, guidelines and space root items point to assets and content items, which the snapshot looks up: the credential needs to read them too.";

const formatCredentialHint = (source: AuthSource): string =>
  match(source)
    .with("header", "mapi-key", () => "Check your Management API key.")
    .with("login", () => sessionExpiredMessage)
    .exhaustive();

const formatStoredEnvironmentHint = (env: ResolvedEnvId): ReadonlyArray<string> =>
  env.source === "stored"
    ? [
        `Used the stored default environment ${env.envId}. If that's the wrong one, change it with \`kontent environment use <id>\`, or pass --envId <id>.`,
      ]
    : [];
