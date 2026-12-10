import { mkdtemp, readdir, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterAll, describe, expect, inject, it } from "vitest";
import { randomSuffix } from "../helpers/environment.js";
import { requireE2eConfig } from "./helpers/config.js";
import { type CliRunOptions, parseStdout, runCli } from "./helpers/runCli.js";

const config = requireE2eConfig();
const { envId } = inject("e2e");

const typeCodename = `snapshot_${randomSuffix()}`;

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

const codenames = (text: string): ReadonlyArray<string> =>
  (JSON.parse(text) as ReadonlyArray<Readonly<{ codename: string }>>).map(
    ({ codename }) => codename,
  );

// The other e2e files expect the clone to hold none of this file's model, so the type
// created here is deleted here, by the test or, when that fails, by afterAll.
describe("kontent model snapshot e2e", () => {
  let folder: string;
  let afterSecondSnapshot: Readonly<Record<string, FolderFile>>;

  const mapi = async (
    endpoint: string,
    extraArgs: ReadonlyArray<string>,
    options?: CliRunOptions,
  ) =>
    runCli(
      ["mapi", endpoint, "--envId", envId, "--mapiKey", config.mapiKey, ...extraArgs],
      options,
    );

  const takeSnapshot = async (snapshotEnvId: string, extraArgs: ReadonlyArray<string> = []) =>
    runCli([
      "model",
      "snapshot",
      "--envId",
      snapshotEnvId,
      "--mapiKey",
      config.mapiKey,
      "--path",
      folder,
      ...extraArgs,
    ]);

  afterAll(async () => {
    await mapi(`types/codename/${typeCodename}`, ["-X", "DELETE"]);
  });

  it("takes a snapshot of the clone into a new folder", async () => {
    folder = join(await mkdtemp(join(tmpdir(), "kontent-e2e-")), "content-model");
    const created = await mapi("types", ["--input", "-"], {
      stdin: JSON.stringify({
        name: `Snapshot ${typeCodename}`,
        codename: typeCodename,
        elements: [{ type: "text", name: "Title", codename: "title" }],
      }),
    });
    expect(created.exitCode).toBe(0);

    const result = await takeSnapshot(envId);

    expect(result.exitCode).toBe(0);
    expect(parseStdout(result)).toMatchObject({
      formatVersion: "1.0",
      generatedFromEnvironmentId: envId.toLowerCase(),
      entities: expect.arrayContaining([
        "contentTypes",
        "contentTypeSnippets",
        "taxonomies",
      ]) as unknown,
    });
    const files = await readFolder(folder);
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining(["metadata.json", "contentTypes.json", "contentTypeSnippets.json"]),
    );
    expect(codenames(files["contentTypes.json"]?.text ?? "[]")).toContain(typeCodename);
  });

  it("writes nothing when taken again", async () => {
    const before = await readFolder(folder);

    const result = await takeSnapshot(envId);

    expect(result.exitCode).toBe(0);
    expect(result.stderr).toContain("is up to date");
    afterSecondSnapshot = await readFolder(folder);
    expect(afterSecondSnapshot).toEqual(before);
  });

  it("drops a content type deleted from the environment", async () => {
    const deleted = await mapi(`types/codename/${typeCodename}`, ["-X", "DELETE"]);
    expect(deleted.exitCode).toBe(0);

    const result = await takeSnapshot(envId);

    expect(result.exitCode).toBe(0);
    const files = await readFolder(folder);
    expect(codenames(files["contentTypes.json"]?.text ?? "[]")).not.toContain(typeCodename);
    expect(Object.keys(files).sort()).toEqual(Object.keys(afterSecondSnapshot).sort());
  });

  it("refuses to take another environment's snapshot into the folder", async () => {
    const before = await readFolder(folder);

    const result = await takeSnapshot(config.sourceEnvId);

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain(
      `holds a snapshot of environment ${envId.toLowerCase()}, not ${config.sourceEnvId}`,
    );
    expect(await readFolder(folder)).toEqual(before);
  });

  it("replaces the folder with another environment's snapshot on request", async () => {
    const result = await takeSnapshot(config.sourceEnvId, ["--replaceEnvironment"]);

    expect(result.exitCode).toBe(0);
    expect(parseStdout(result)).toMatchObject({
      generatedFromEnvironmentId: config.sourceEnvId.toLowerCase(),
    });
  });
});
