import { describe, expect, it } from "vitest";
import yargs from "yargs";
import { pullCommand } from "../../src/cli/commands/model/pull/pull.js";
import { addLogLevelOptions } from "../../src/cli/log.js";

const ENV_ID = "11111111-2222-3333-4444-555555555555";

type Parsed = Readonly<{
  path?: string | undefined;
  envId?: string | undefined;
  mapiKey?: string | undefined;
  replaceEnvironment?: boolean | undefined;
}>;

// The real command definition with a handler that only records what yargs parsed.
const parse = async (
  argv: ReadonlyArray<string>,
): Promise<Readonly<{ parsed: Parsed | undefined; failure: string | undefined }>> => {
  let parsed: Parsed | undefined;
  try {
    await addLogLevelOptions(yargs([...argv]))
      .command({
        command: pullCommand.command,
        describe: pullCommand.describe,
        builder: (b) => pullCommand.builder(b),
        handler: (args) => {
          parsed = args;
        },
      })
      .strict()
      .exitProcess(false)
      .fail(false)
      .parseAsync();
    return { parsed, failure: undefined };
  } catch (cause) {
    return { parsed, failure: cause instanceof Error ? cause.message : String(cause) };
  }
};

describe("kontent model pull argument parsing", () => {
  it("defaults the folder to ./content-model", async () => {
    const { parsed, failure } = await parse(["pull"]);

    expect(failure).toBeUndefined();
    expect(parsed?.path).toBe("./content-model");
    expect(parsed?.replaceEnvironment).toBe(false);
  });

  it("takes --replaceEnvironment as a switch", async () => {
    const { parsed, failure } = await parse(["pull", "--replaceEnvironment"]);

    expect(failure).toBeUndefined();
    expect(parsed?.replaceEnvironment).toBe(true);
  });

  it("takes the folder, the environment and the key from the flags", async () => {
    const { parsed, failure } = await parse([
      "pull",
      "--path",
      "content-model",
      "--envId",
      ENV_ID,
      "--mapiKey",
      "secret",
    ]);

    expect(failure).toBeUndefined();
    expect(parsed).toMatchObject({ path: "content-model", envId: ENV_ID, mapiKey: "secret" });
  });

  it.each([
    { flag: "--path", message: "--path must not be empty." },
    { flag: "--envId", message: "--envId must not be empty." },
    { flag: "--mapiKey", message: "--mapiKey must not be empty." },
  ])("rejects an empty $flag", async ({ flag, message }) => {
    const { parsed, failure } = await parse(["pull", flag, " "]);

    expect(parsed).toBeUndefined();
    expect(failure).toBe(message);
  });

  it("rejects an unknown flag", async () => {
    const { parsed, failure } = await parse(["pull", "--include"]);

    expect(parsed).toBeUndefined();
    expect(failure).toContain("Unknown argument");
  });
});
