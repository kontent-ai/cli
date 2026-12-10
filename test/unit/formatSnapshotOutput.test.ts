import { describe, expect, it } from "vitest";
import { formatSnapshotOutput } from "../../src/cli/commands/model/snapshot/formatOutput.js";
import type {
  SnapshotError,
  SnapshotOutcome,
} from "../../src/cli/commands/model/snapshot/runSnapshot.js";
import type { ResolvedEnvId } from "../../src/core/environment/envId.js";
import { err, ok } from "../../src/core/lib/result.js";

const ENV_ID = "11111111-2222-3333-4444-555555555555";
const FLAG_ENV: ResolvedEnvId = { envId: ENV_ID, source: "flag" };
const STORED_ENV: ResolvedEnvId = { envId: ENV_ID, source: "stored" };
const PATH = "./content-model";
const METADATA = '{\n  "formatVersion": "1.0"\n}';

const outcome = (overrides: Partial<SnapshotOutcome> = {}) =>
  ok<SnapshotOutcome>({
    metadata: METADATA,
    env: FLAG_ENV,
    authSource: "login",
    written: 3,
    deleted: 1,
    unchanged: 6,
    leftOut: [],
    warnings: [],
    jsonParameterCount: 0,
    ...overrides,
  });

const failure = (error: SnapshotError) => formatSnapshotOutput(err(error), PATH);

const stderrText = (output: ReturnType<typeof formatSnapshotOutput>) =>
  output.stderr.map((line) => line.text).join("\n");

describe("formatSnapshotOutput", () => {
  it("prints metadata.json on stdout and what changed on stderr", () => {
    const output = formatSnapshotOutput(outcome(), PATH);

    expect(output.stdout).toBe(`${METADATA}\n`);
    expect(output.stderr).toEqual([
      {
        level: "info",
        text: `Took a snapshot of environment ${ENV_ID} in ${PATH}: 3 written, 1 deleted, 6 unchanged.`,
      },
    ]);
    expect(output.outcome).toEqual({ status: "success", properties: { "auth-source": "login" } });
  });

  it("still prints metadata.json when nothing changed", () => {
    const output = formatSnapshotOutput(outcome({ written: 0, deleted: 0, unchanged: 10 }), PATH);

    expect(output.stdout).toBe(`${METADATA}\n`);
    expect(stderrText(output)).toBe(
      `The snapshot of environment ${ENV_ID} in ${PATH} is up to date.`,
    );
    expect(output.outcome.status).toBe("success");
  });

  it("passes data-ops' warnings on to stderr, each once", () => {
    const warning = 'Found asset id "a1" of a non-existent asset in the rich text.';
    const output = formatSnapshotOutput(outcome({ warnings: [warning, warning] }), PATH);

    expect(output.stderr.slice(1)).toEqual([{ level: "warning", text: warning }]);
    expect(output.outcome.status).toBe("success");
  });

  it.each([
    { count: 1, text: "1 custom element keeps its json_parameters in the snapshot." },
    { count: 3, text: "3 custom elements keep their json_parameters in the snapshot." },
  ])("reminds on stderr that $count json_parameters stay", ({ count, text }) => {
    const output = formatSnapshotOutput(outcome({ jsonParameterCount: count }), PATH);

    expect(output.stderr).toHaveLength(2);
    expect(output.stderr[1]).toEqual({
      level: "info",
      text: `${text} Kontent.ai's docs say never to store API keys or other sensitive data there.`,
    });
  });

  it("warns which kinds it left out and not to sync them, and still succeeds", () => {
    const output = formatSnapshotOutput(
      outcome({
        leftOut: [
          { kind: "collections", cause: "forbidden" },
          { kind: "spaces", cause: "dependency", dependencies: ["collections"] },
        ],
      }),
      PATH,
    );

    expect(output.stdout).toBe(`${METADATA}\n`);
    expect(output.stderr.slice(1)).toEqual([
      {
        level: "warning",
        text: "Left out collections: this credential can't read it (HTTP 403).",
      },
      {
        level: "warning",
        text: "Left out spaces: it refers to collections, which this credential can't read (HTTP 403).",
      },
      {
        level: "warning",
        text: "Don't sync collections, spaces from this snapshot: data-ops sync reads a kind without a file as empty and would remove its entities from the target environment.",
      },
    ]);
    expect(output.outcome.status).toBe("success");
  });

  it("tells how to set an environment when none is found", () => {
    const output = failure({ kind: "missing-env-id" });

    expect(output.stdout).toBe("");
    expect(stderrText(output)).toContain("--envId <id>");
    expect(stderrText(output)).toContain("kontent environment use <id>");
    expect(output.outcome).toEqual({
      status: "error",
      reason: "failure",
      errorCode: "missing-env-id",
    });
  });

  it.each([
    { reason: "has-other-files" as const, text: "holds other files and isn't a snapshot" },
    {
      reason: "foreign-metadata" as const,
      text: "has a metadata.json that isn't a snapshot's",
    },
  ])("says why it refused a target ($reason) and which targets work", ({ reason, text }) => {
    const output = failure({ kind: "refused-target", reason });

    expect(stderrText(output)).toBe(
      `${PATH} ${text}, so nothing was written. Pass --path with a new folder, an empty one, or a previous snapshot.`,
    );
    expect(output.outcome).toEqual({
      status: "error",
      reason: "failure",
      errorCode: `refused-target:${reason}`,
    });
  });

  it("names both environments when the folder holds another one", () => {
    const otherEnvId = "99999999-8888-7777-6666-555555555555";
    const output = failure({ kind: "other-environment", folderEnvId: otherEnvId, envId: ENV_ID });

    expect(output.stdout).toBe("");
    expect(stderrText(output)).toBe(
      `${PATH} holds a snapshot of environment ${otherEnvId}, not ${ENV_ID}, so nothing was written. Pass --replaceEnvironment to replace it, or --path with another folder.`,
    );
    expect(output.outcome).toEqual({
      status: "error",
      reason: "failure",
      errorCode: "other-environment",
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
      kind: "read-failed",
      target: "contentTypes",
      error: { kind: "transport", message: "Request timed out after 30 s." },
      authSource: "mapi-key",
    });

    expect(output.stdout).toBe("");
    expect(stderrText(output)).toBe(
      "Couldn't read contentTypes, so nothing was written: Request timed out after 30 s.",
    );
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
      kind: "read-failed",
      target: "contentTypes",
      error: { kind: "http", status: 401 },
      authSource,
    });

    expect(stderrText(output)).toBe(
      `The Management API answered HTTP 401 for contentTypes, so nothing was written.\n${hint}`,
    );
    expect(output.outcome).toEqual({
      status: "error",
      reason,
      errorCode: "http-401",
      properties: { "auth-source": authSource },
    });
  });

  it("explains a 403 on the items the content model points to", () => {
    const output = failure({
      kind: "read-failed",
      target: "referenced-items",
      error: { kind: "http", status: 403 },
      authSource: "mapi-key",
    });

    expect(stderrText(output)).toBe(
      "The Management API answered HTTP 403 for a content item the content model points to, so nothing was written.\nDefault values, guidelines and space root items point to assets and content items, which the snapshot looks up: the credential needs to read them too.",
    );
    expect(output.outcome).toEqual({
      status: "error",
      reason: "failure",
      errorCode: "http-403",
      properties: { "auth-source": "mapi-key" },
    });
  });

  it("says every snapshot needs the required kinds when one gives 403", () => {
    const output = failure({
      kind: "required-forbidden",
      kinds: ["contentTypes", "taxonomies"],
      authSource: "login",
      env: FLAG_ENV,
    });

    expect(output.stdout).toBe("");
    expect(stderrText(output)).toBe(
      "The Management API answered HTTP 403 for contentTypes, taxonomies, so nothing was written: every snapshot holds contentTypes, contentTypeSnippets and taxonomies.",
    );
    expect(output.outcome).toEqual({
      status: "error",
      reason: "failure",
      errorCode: "forbidden:required",
      properties: { "auth-source": "login" },
    });
  });

  it("points a required kind's 403 at the stored environment", () => {
    const output = failure({
      kind: "required-forbidden",
      kinds: ["contentTypes"],
      authSource: "login",
      env: STORED_ENV,
    });

    expect(stderrText(output)).toContain(`Used the stored default environment ${ENV_ID}.`);
  });

  it("refuses to drop a kind the folder holds when it gives 403", () => {
    const output = failure({
      kind: "held-left-out",
      leftOut: [{ kind: "workflows", cause: "forbidden" }],
      authSource: "mapi-key",
    });

    expect(output.stdout).toBe("");
    expect(stderrText(output)).toBe(
      `Left out workflows: this credential can't read it (HTTP 403).\n${PATH} already holds workflows, so nothing was written: a snapshot never deletes what it couldn't read. Use a credential that can read them, or pass --path with a new folder.`,
    );
    expect(output.outcome).toEqual({
      status: "error",
      reason: "failure",
      errorCode: "forbidden:held",
      properties: { "auth-source": "mapi-key" },
    });
  });

  it.each<Readonly<{ error: SnapshotError; errorCode: string; text: string }>>([
    {
      error: { kind: "conversion-failed", message: "Cannot find root item { id: x }." },
      errorCode: "conversion-failed",
      text: "Couldn't convert the content model, so nothing was written: Cannot find root item { id: x }.",
    },
    {
      error: { kind: "files-failed", message: "EACCES: permission denied" },
      errorCode: "files-failed",
      text: `Couldn't update ${PATH}: EACCES: permission denied`,
    },
  ])("fails with $errorCode on stderr only", ({ error, errorCode, text }) => {
    const output = failure(error);

    expect(output.stdout).toBe("");
    expect(output.stderr).toEqual([{ level: "error", text }]);
    expect(output.outcome).toEqual({ status: "error", reason: "failure", errorCode });
  });
});
