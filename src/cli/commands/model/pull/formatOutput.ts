import { match } from "ts-pattern";
import { isSessionRejected } from "../../../../core/auth/session.js";
import type { ResolvedEnvId } from "../../../../core/environment/envId.js";
import { isErr, type Result } from "../../../../core/lib/result.js";
import type { AuthSource } from "../../../../core/mapi/credential.js";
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
} from "../../shared/passthroughOutput.js";
import { sessionExpiredMessage } from "../../shared/sessionExpired.js";
import type { PullError, PullOutcome } from "./runPull.js";

/** The manifest goes to stdout; what happened to the folder goes to stderr. */
export const formatPullOutput = (
  result: Result<PullOutcome, PullError>,
  path: string,
): PassthroughOutput =>
  isErr(result)
    ? formatErrorOutput(result.error, path)
    : {
        stdout: result.value.manifest,
        stderr: [
          { level: "info", text: formatSummary(result.value, path) },
          ...(result.value.leftOutKindNames.length === 0
            ? []
            : [
                {
                  level: "warning" as const,
                  text: formatLeftOutKinds(result.value.leftOutKindNames),
                },
              ]),
          ...(result.value.omittedJsonParameters === 0
            ? []
            : [
                {
                  level: "info" as const,
                  text: formatOmittedJsonParameters(result.value.omittedJsonParameters),
                },
              ]),
        ],
        outcome: { status: "success", properties: { "auth-source": result.value.authSource } },
      };

const formatSummary = (outcome: PullOutcome, path: string): string =>
  outcome.written === 0 && outcome.deleted === 0
    ? `The content model of environment ${outcome.env.envId} in ${path} is up to date.`
    : `Pulled the content model of environment ${outcome.env.envId} into ${path}: ${outcome.written} written, ${outcome.deleted} deleted, ${outcome.unchanged} unchanged.`;

const formatLeftOutKinds = (kindNames: ReadonlyArray<string>): string =>
  `Left out ${kindNames.join(", ")}, which this credential can't read (HTTP 403). The manifest lists only the kinds that were pulled.`;

const formatOmittedJsonParameters = (count: number): string =>
  `Left out the json_parameters of ${count} custom ${count === 1 ? "element" : "elements"}: they can hold API keys, and the content model folder never contains them.`;

const formatErrorOutput = (error: PullError, path: string): PassthroughOutput =>
  match(error)
    .returnType<PassthroughOutput>()
    .with({ kind: "missing-env-id" }, () => MISSING_ENV_ID_OUTPUT)
    .with({ kind: "config-unreadable" }, (e) =>
      failedOutput(e.message, createFailureOutcome(e.kind)),
    )
    .with({ kind: "refused-target" }, ({ reason }) =>
      failedOutput(
        reason === "foreign-manifest"
          ? `${path} has a manifest.json that isn't a content model manifest, so nothing was written. Pass --path with a new folder, an empty one, or one a previous pull wrote.`
          : `${path} holds other files and isn't a content model folder, so nothing was written. Pass --path with a new folder, an empty one, or one a previous pull wrote.`,
        createFailureOutcome(`refused-target:${reason}`),
      ),
    )
    .with({ kind: "other-environment" }, ({ folderEnvId, envId }) =>
      failedOutput(
        `${path} holds the content model of environment ${folderEnvId}, not ${envId}, so nothing was written. Pass --replaceEnvironment to replace it, or --path with another folder.`,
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
    .with({ kind: "invalid-endpoint" }, ({ message }) =>
      failedOutput(message, createFailureOutcome("invalid-endpoint")),
    )
    .with({ kind: "transport" }, ({ kindName, message, authSource }) =>
      failedOutput(
        `Couldn't fetch ${kindName}: ${message}`,
        createFailureOutcome("transport", { "auth-source": authSource }),
      ),
    )
    .with({ kind: "http-failure" }, ({ kindName, status, authSource }) => {
      const isLoginRequired = isSessionRejected({ status, isLoginToken: authSource === "login" });
      return failedOutput(
        [
          `The Management API answered HTTP ${status} for ${kindName}, so nothing was written.`,
          ...(status === 401 ? [formatCredentialHint(authSource)] : []),
        ].join("\n"),
        createLoginAwareFailureOutcome({
          isLoginRequired,
          errorCode: `http-${status}`,
          properties: { "auth-source": authSource },
        }),
      );
    })
    .with({ kind: "forbidden-kinds", reason: "required" }, ({ kindNames, authSource, env }) =>
      failedOutput(
        [
          `The Management API answered HTTP 403 for ${kindNames.join(", ")}, so nothing was written: every content model folder holds types and snippets.`,
          ...formatStoredEnvironmentHint(env),
        ].join("\n"),
        createFailureOutcome("forbidden:required", { "auth-source": authSource }),
      ),
    )
    .with({ kind: "forbidden-kinds", reason: "held" }, ({ kindNames, authSource }) =>
      failedOutput(
        `The Management API answered HTTP 403 for ${kindNames.join(", ")}, which ${path} already holds, so nothing was written: a pull never deletes what it couldn't read. Use a credential that can read ${kindNames.join(", ")}, or pass --path with a new folder.`,
        createFailureOutcome("forbidden:held", { "auth-source": authSource }),
      ),
    )
    .with({ kind: "unexpected-shape" }, ({ kindName }) =>
      failedOutput(
        `The Management API's answer for ${kindName} had an unexpected shape, so nothing was written.`,
        createFailureOutcome("unexpected-shape"),
      ),
    )
    .with({ kind: "no-safe-name" }, ({ kindNames }) =>
      failedOutput(
        `Some entities in ${kindNames.join(", ")} have neither a safe codename nor a valid id, so nothing was written.`,
        createFailureOutcome("no-safe-name"),
      ),
    )
    .with({ kind: "files-failed" }, ({ message }) =>
      failedOutput(`Couldn't update ${path}: ${message}`, createFailureOutcome("files-failed")),
    )
    .exhaustive();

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
