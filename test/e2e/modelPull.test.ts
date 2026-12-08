import { mkdtemp, readdir, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterAll, describe, expect, inject, it } from "vitest";
import { randomSuffix } from "../helpers/environment.js";
import { requireE2eConfig } from "./helpers/config.js";
import { type CliRunOptions, parseStdout, runCli } from "./helpers/runCli.js";

const config = requireE2eConfig();
const { envId } = inject("e2e");

const typeCodename = `pulled_${randomSuffix()}`;
const typeFile = join("types", `${typeCodename}.json`);

type FolderFile = Readonly<{ text: string; mtimeMs: number }>;

/** Every file under the folder, keyed by its path relative to it. */
const readFolder = async (root: string): Promise<Readonly<Record<string, FolderFile>>> => {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const paths = entries.filter((entry) => entry.isFile()).map((e) => join(e.parentPath, e.name));
  return Object.fromEntries(
    await Promise.all(
      paths.map(
        async (path): Promise<readonly [string, FolderFile]> => [
          relative(root, path),
          { text: await readFile(path, "utf8"), mtimeMs: (await stat(path)).mtimeMs },
        ],
      ),
    ),
  );
};

// The other e2e files expect the clone to hold none of this file's model, so the type
// created here is deleted here, by the test or, when that fails, by afterAll.
describe("kontent model pull e2e", () => {
  let folder: string;
  let afterSecondPull: Readonly<Record<string, FolderFile>>;

  const mapi = async (
    endpoint: string,
    extraArgs: ReadonlyArray<string>,
    options?: CliRunOptions,
  ) =>
    runCli(
      ["mapi", endpoint, "--envId", envId, "--mapiKey", config.mapiKey, ...extraArgs],
      options,
    );

  const pull = async (pulledEnvId: string, extraArgs: ReadonlyArray<string> = []) =>
    runCli([
      "model",
      "pull",
      "--envId",
      pulledEnvId,
      "--mapiKey",
      config.mapiKey,
      "--path",
      folder,
      ...extraArgs,
    ]);

  afterAll(async () => {
    await mapi(`types/codename/${typeCodename}`, ["-X", "DELETE"]);
  });

  it("pulls the clone into a new folder", async () => {
    folder = join(await mkdtemp(join(tmpdir(), "kontent-e2e-")), "content-model");
    const created = await mapi("types", ["--input", "-"], {
      stdin: JSON.stringify({
        name: `Pulled ${typeCodename}`,
        codename: typeCodename,
        elements: [{ type: "text", name: "Title", codename: "title" }],
      }),
    });
    expect(created.exitCode).toBe(0);

    const result = await pull(envId);

    expect(result.exitCode).toBe(0);
    expect(parseStdout(result)).toMatchObject({
      format_version: "1.0",
      environment_id: envId,
      kinds: expect.arrayContaining(["types", "snippets"]) as unknown,
    });
    const files = await readFolder(folder);
    expect(Object.keys(files)).toContain("manifest.json");
    expect(JSON.parse(files[typeFile]?.text ?? "{}")).toMatchObject({ codename: typeCodename });
  });

  it("writes nothing when pulled again", async () => {
    const before = await readFolder(folder);

    const result = await pull(envId);

    expect(result.exitCode).toBe(0);
    expect(result.stderr).toContain("is up to date");
    afterSecondPull = await readFolder(folder);
    expect(afterSecondPull).toEqual(before);
  });

  it("removes the file of a content type deleted from the environment", async () => {
    const deleted = await mapi(`types/codename/${typeCodename}`, ["-X", "DELETE"]);
    expect(deleted.exitCode).toBe(0);

    const result = await pull(envId);

    expect(result.exitCode).toBe(0);
    const paths = Object.keys(await readFolder(folder)).sort();
    expect(paths).not.toContain(typeFile);
    expect(paths).toEqual(
      Object.keys(afterSecondPull)
        .filter((path) => path !== typeFile)
        .sort(),
    );
  });

  it("refuses to pull another environment into the folder", async () => {
    const before = await readFolder(folder);

    const result = await pull(config.sourceEnvId);

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain(
      `holds the content model of environment ${envId}, not ${config.sourceEnvId}`,
    );
    expect(await readFolder(folder)).toEqual(before);
  });

  it("replaces the folder with another environment's content model on request", async () => {
    const result = await pull(config.sourceEnvId, ["--replaceEnvironment"]);

    expect(result.exitCode).toBe(0);
    expect(parseStdout(result)).toMatchObject({ environment_id: config.sourceEnvId });
  });
});
