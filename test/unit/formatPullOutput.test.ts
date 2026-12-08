import { describe, expect, it } from "vitest";
import { formatPullOutput } from "../../src/cli/commands/model/pull/formatOutput.js";
import type { PullError, PullOutcome } from "../../src/cli/commands/model/pull/runPull.js";
import type { ResolvedEnvId } from "../../src/core/environment/envId.js";
import { err, ok } from "../../src/core/lib/result.js";

const ENV_ID = "11111111-2222-3333-4444-555555555555";
const FLAG_ENV: ResolvedEnvId = { envId: ENV_ID, source: "flag" };
const STORED_ENV: ResolvedEnvId = { envId: ENV_ID, source: "stored" };
const PATH = "./content-model";
const MANIFEST = '{\n  "format_version": "1.0"\n}\n';

const outcome = (overrides: Partial<PullOutcome> = {}) =>
  ok<PullOutcome>({
    manifest: MANIFEST,
    env: FLAG_ENV,
    authSource: "login",
    written: 3,
    deleted: 1,
    unchanged: 4,
    omittedJsonParameters: 0,
    leftOutKindNames: [],
    ...overrides,
  });

const failure = (error: PullError) => formatPullOutput(err(error), PATH);

const stderrText = (output: ReturnType<typeof formatPullOutput>) =>
  output.stderr.map((line) => line.text).join("\n");

describe("formatPullOutput", () => {
  it("prints the manifest on stdout and what changed on stderr", () => {
    const output = formatPullOutput(outcome(), PATH);

    expect(output.stdout).toBe(MANIFEST);
    expect(output.stderr).toEqual([
      {
        level: "info",
        text: `Pulled the content model of environment ${ENV_ID} into ${PATH}: 3 written, 1 deleted, 4 unchanged.`,
      },
    ]);
    expect(output.outcome.status).toBe("success");
    expect(output.outcome).toEqual({ status: "success", properties: { "auth-source": "login" } });
  });

  it("still prints the manifest when nothing changed", () => {
    const output = formatPullOutput(outcome({ written: 0, deleted: 0, unchanged: 8 }), PATH);

    expect(output.stdout).toBe(MANIFEST);
    expect(stderrText(output)).toBe(
      `The content model of environment ${ENV_ID} in ${PATH} is up to date.`,
    );
    expect(output.outcome.status).toBe("success");
  });

  it.each([
    { count: 1, text: "Left out the json_parameters of 1 custom element:" },
    { count: 3, text: "Left out the json_parameters of 3 custom elements:" },
  ])("says on stderr that $count json_parameters were left out", ({ count, text }) => {
    const output = formatPullOutput(outcome({ omittedJsonParameters: count }), PATH);

    expect(output.stderr).toHaveLength(2);
    expect(output.stderr[1]).toEqual({
      level: "info",
      text: expect.stringContaining(text) as unknown,
    });
    expect(output.stdout).toBe(MANIFEST);
  });

  it("warns on stderr which kinds it left out, and still succeeds", () => {
    const output = formatPullOutput(
      outcome({ leftOutKindNames: ["taxonomies", "workflows"], omittedJsonParameters: 1 }),
      PATH,
    );

    expect(output.stdout).toBe(MANIFEST);
    expect(output.stderr[1]).toEqual({
      level: "warning",
      text: "Left out taxonomies, workflows, which this credential can't read (HTTP 403). The manifest lists only the kinds that were pulled.",
    });
    expect(output.stderr).toHaveLength(3);
    expect(output.outcome.status).toBe("success");
    expect(output.outcome.status).toBe("success");
  });

  it("tells how to set an environment when none is found", () => {
    const output = failure({ kind: "missing-env-id" });

    expect(output.stdout).toBe("");
    expect(stderrText(output)).toContain("--envId <id>");
    expect(stderrText(output)).toContain("kontent environment use <id>");
    expect(output.outcome.status).toBe("error");
    expect(output.outcome).toEqual({
      status: "error",
      reason: "failure",
      errorCode: "missing-env-id",
    });
  });

  it.each([
    {
      reason: "has-other-files" as const,
      text: "holds other files and isn't a content model folder",
    },
    {
      reason: "foreign-manifest" as const,
      text: "has a manifest.json that isn't a content model manifest",
    },
  ])("says why it refused a target ($reason) and which targets work", ({ reason, text }) => {
    const output = failure({ kind: "refused-target", reason });

    expect(stderrText(output)).toContain(`${PATH} ${text}, so nothing was written.`);
    expect(stderrText(output)).toContain(
      "a new folder, an empty one, or one a previous pull wrote",
    );
    expect(output.outcome.status).toBe("error");
    expect(output.outcome).toEqual({
      status: "error",
      reason: "failure",
      errorCode: `refused-target:${reason}`,
    });
  });

  it("explains where a credential can come from when none is found", () => {
    const output = failure({ kind: "auth-failed", error: { kind: "not-logged-in" } });

    expect(stderrText(output)).toBe(
      "No Management API credential found. Run `kontent login`, or pass --mapiKey <key>, or set KONTENT_MAPI_KEY.",
    );
    expect(output.outcome).toEqual({
      status: "error",
      reason: "auth-required",
      errorCode: "auth:not-logged-in",
    });
  });

  it("asks to log in again when the session expired", () => {
    const output = failure({
      kind: "auth-failed",
      error: { kind: "session-expired", refreshError: { kind: "refresh-rejected", cause: "x" } },
    });

    expect(stderrText(output)).toContain("kontent login");
    expect(output.outcome).toEqual({
      status: "error",
      reason: "auth-required",
      errorCode: "auth:session-expired",
    });
  });

  it("names the kind a transport failure hit", () => {
    const output = failure({
      kind: "transport",
      kindName: "types",
      message: "fetch failed: getaddrinfo ENOTFOUND",
      authSource: "mapi-key",
    });

    expect(output.stdout).toBe("");
    expect(stderrText(output)).toBe("Couldn't fetch types: fetch failed: getaddrinfo ENOTFOUND");
    expect(output.outcome).toEqual({
      status: "error",
      reason: "failure",
      errorCode: "transport",
      properties: { "auth-source": "mapi-key" },
    });
  });

  it.each([
    {
      authSource: "login" as const,
      hint: "Your session is no longer valid. Run `kontent login` to sign in again.",
      reason: "auth-required" as const,
    },
    {
      authSource: "mapi-key" as const,
      hint: "Check your Management API key.",
      reason: "failure" as const,
    },
  ])("points a 401 at the $authSource credential", ({ authSource, hint, reason }) => {
    const output = failure({
      kind: "http-failure",
      kindName: "types",
      status: 401,
      authSource,
    });

    expect(stderrText(output)).toBe(
      `The Management API answered HTTP 401 for types, so nothing was written.\n${hint}`,
    );
    expect(output.outcome).toEqual({
      status: "error",
      reason,
      errorCode: "http-401",
      properties: { "auth-source": authSource },
    });
  });

  it("names both environments when the folder holds another one", () => {
    const otherEnvId = "99999999-8888-7777-6666-555555555555";
    const output = failure({ kind: "other-environment", folderEnvId: otherEnvId, envId: ENV_ID });

    expect(output.stdout).toBe("");
    expect(stderrText(output)).toBe(
      `${PATH} holds the content model of environment ${otherEnvId}, not ${ENV_ID}, so nothing was written. Pass --replaceEnvironment to replace it, or --path with another folder.`,
    );
    expect(output.outcome.status).toBe("error");
    expect(output.outcome).toEqual({
      status: "error",
      reason: "failure",
      errorCode: "other-environment",
    });
  });

  it("says every folder needs types and snippets when a required kind gives 403", () => {
    const output = failure({
      kind: "forbidden-kinds",
      reason: "required",
      kindNames: ["types", "snippets"],
      authSource: "login",
      env: FLAG_ENV,
    });

    expect(output.stdout).toBe("");
    expect(stderrText(output)).toBe(
      "The Management API answered HTTP 403 for types, snippets, so nothing was written: every content model folder holds types and snippets.",
    );
    expect(output.outcome.status).toBe("error");
    expect(output.outcome).toEqual({
      status: "error",
      reason: "failure",
      errorCode: "forbidden:required",
      properties: { "auth-source": "login" },
    });
  });

  it("points a required kind's 403 at the stored environment", () => {
    const output = failure({
      kind: "forbidden-kinds",
      reason: "required",
      kindNames: ["types"],
      authSource: "login",
      env: STORED_ENV,
    });

    expect(stderrText(output)).toContain("answered HTTP 403 for types");
    expect(stderrText(output)).toContain(`Used the stored default environment ${ENV_ID}.`);
  });

  it("refuses to drop a kind the folder holds when it gives 403", () => {
    const output = failure({
      kind: "forbidden-kinds",
      reason: "held",
      kindNames: ["workflows"],
      authSource: "mapi-key",
      env: FLAG_ENV,
    });

    expect(output.stdout).toBe("");
    expect(stderrText(output)).toBe(
      `The Management API answered HTTP 403 for workflows, which ${PATH} already holds, so nothing was written: a pull never deletes what it couldn't read. Use a credential that can read workflows, or pass --path with a new folder.`,
    );
    expect(output.outcome.status).toBe("error");
    expect(output.outcome).toEqual({
      status: "error",
      reason: "failure",
      errorCode: "forbidden:held",
      properties: { "auth-source": "mapi-key" },
    });
  });

  it.each<Readonly<{ error: PullError; errorCode: string; text: string }>>([
    {
      error: { kind: "invalid-endpoint", message: "The URL is outside Kontent.ai." },
      errorCode: "invalid-endpoint",
      text: "The URL is outside Kontent.ai.",
    },
    {
      error: { kind: "unexpected-shape", kindName: "languages" },
      errorCode: "unexpected-shape",
      text: "answer for languages had an unexpected shape, so nothing was written.",
    },
    {
      error: { kind: "no-safe-name", kindNames: ["types", "languages"] },
      errorCode: "no-safe-name",
      text: "Some entities in types, languages have neither a safe codename nor a valid id",
    },
    {
      error: { kind: "files-failed", message: "EACCES: permission denied" },
      errorCode: "files-failed",
      text: `Couldn't update ${PATH}: EACCES: permission denied`,
    },
  ])("fails with $errorCode on stderr only", ({ error, errorCode, text }) => {
    const output = failure(error);

    expect(output.stdout).toBe("");
    expect(output.stderr).toEqual([
      { level: "error", text: expect.stringContaining(text) as unknown },
    ]);
    expect(output.outcome.status).toBe("error");
    expect(output.outcome).toEqual({ status: "error", reason: "failure", errorCode });
  });
});
