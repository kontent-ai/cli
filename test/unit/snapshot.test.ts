import { basename, dirname, join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type {
  KindReads,
  MapiReadError,
  ModelSnapshotSource,
} from "../../src/cli/adapters/mapi/modelSnapshot.js";
import {
  type SnapshotEffects,
  type SnapshotInput,
  snapshot,
} from "../../src/cli/commands/model/snapshot/runSnapshot.js";
import type { Logger } from "../../src/cli/log.js";
import { fromNullable, none, some } from "../../src/core/lib/option.js";
import { err, ok } from "../../src/core/lib/result.js";
import { snapshotFileText } from "../../src/core/modelSnapshot/fileText.js";
import {
  type KindData,
  type SnapshotKind,
  snapshotKinds,
} from "../../src/core/modelSnapshot/kinds.js";
import { assertOk } from "../helpers/assertResult.js";

const ENV_ID = "11111111-2222-3333-4444-555555555555";
const OTHER_ENV_ID = "99999999-8888-7777-6666-555555555555";
const ROOT = "content-model";
const FIRST_RUN_MS = Date.parse("2026-12-10T08:00:00.000Z");
const SECOND_RUN_MS = Date.parse("2026-12-10T09:00:00.000Z");
const HOME_ID = "17e30000-0000-4000-8000-000000000001";

const ARTICLE = {
  id: "7a1b6c2e-0d4f-4b8a-9c3e-1f2a3b4c5d01",
  codename: "article",
  name: "Article",
  last_modified: "2026-11-02T08:00:00.0000000Z",
  elements: [],
};
const PAGE = { ...ARTICLE, id: "7a1b6c2e-0d4f-4b8a-9c3e-1f2a3b4c5d02", codename: "page" };
const COLLECTION = {
  id: "00000000-0000-0000-0000-000000000000",
  codename: "default",
  name: "Default",
};
const LANGUAGE = {
  id: "00000000-0000-0000-0000-000000000000",
  codename: "default",
  name: "Default",
  is_active: true,
  is_default: true,
};
const SPACE = {
  id: "5ace0000-0000-4000-8000-000000000001",
  codename: "website",
  name: "Website",
  root_item: { id: HOME_ID },
  collections: [],
};
const HOME = { id: HOME_ID, codename: "home", name: "Home" };

const ENVIRONMENT = {
  contentTypes: [ARTICLE],
  contentTypeSnippets: [],
  taxonomies: [],
  collections: [COLLECTION],
  assetFolders: [],
  spaces: [SPACE],
  languages: [LANGUAGE],
  livePreview: { status: "enabled" },
  workflows: [],
} as unknown as KindData;

type Environment = Readonly<{
  data?: Partial<KindData>;
  /** Kinds whose read fails, and how. */
  failures?: Partial<Record<SnapshotKind, MapiReadError>>;
  items?: ReadonlyArray<object>;
  itemsFailure?: MapiReadError;
}>;

const FORBIDDEN: MapiReadError = { kind: "http", status: 403 };

const fakeSource = (environment: Environment) => {
  const data = { ...ENVIRONMENT, ...environment.data };
  const failures = environment.failures ?? {};
  const read = (kind: SnapshotKind) => {
    const failure = failures[kind];
    return failure === undefined ? ok(data[kind]) : err(failure);
  };
  return {
    readKinds: vi.fn(
      async () =>
        await Promise.resolve(
          Object.fromEntries(snapshotKinds.map((kind) => [kind, read(kind)])) as KindReads,
        ),
    ),
    readAssets: vi.fn(async (_ids: ReadonlyArray<string>) => await Promise.resolve(ok([]))),
    readItems: vi.fn(async (_ids: ReadonlyArray<string>) =>
      environment.itemsFailure === undefined
        ? await Promise.resolve(ok([...(environment.items ?? [HOME])] as never))
        : await Promise.resolve(err(environment.itemsFailure)),
    ),
  } satisfies ModelSnapshotSource;
};

const byName = (a: string, b: string): number => a.localeCompare(b);

/** A folder in memory: file paths to text, plus the folders that exist. */
const memoryFiles = (initial: Readonly<Record<string, string>>) => {
  const texts = new Map(Object.entries(initial).map(([path, text]) => [join(ROOT, path), text]));
  const folders = new Set(texts.size === 0 ? [] : [ROOT]);
  const children = (dir: string) =>
    [...texts.keys()].filter((path) => dirname(path) === dir).map((path) => basename(path));

  const fileAccess = {
    entries: vi.fn(async (dir: string) => ok(folders.has(dir) ? some(children(dir)) : none)),
    readText: vi.fn(async (path: string) => ok(fromNullable(texts.get(path)))),
    writeText: vi.fn(async (path: string, text: string) => {
      texts.set(path, text);
      return await Promise.resolve(ok(undefined));
    }),
    makeDir: vi.fn(async (dir: string) => {
      folders.add(dir);
      return await Promise.resolve(ok(undefined));
    }),
    removeFile: vi.fn(async (path: string) => {
      texts.delete(path);
      return await Promise.resolve(ok(undefined));
    }),
  } satisfies SnapshotEffects["files"];

  return {
    fileAccess,
    read: (name: string) => texts.get(join(ROOT, name)),
    names: () => [...texts.keys()].map((path) => basename(path)).sort(byName),
    snapshot: () =>
      Object.fromEntries([...texts.entries()].map(([path, text]) => [basename(path), text])),
  };
};

const fakeLogger: Logger = { info: () => {}, warning: () => {}, error: () => {}, isVerbose: false };

const fakeEffects = (
  options: Readonly<{
    environment?: Environment;
    files?: Readonly<Record<string, string>>;
    nowMs?: number;
  }> = {},
) => {
  const fs = memoryFiles(options.files ?? {});
  const source = fakeSource(options.environment ?? {});
  const effects = {
    logger: fakeLogger,
    config: { read: vi.fn(async () => await Promise.resolve(ok({}))) },
    session: {
      tokens: vi.fn(async () => await Promise.resolve(ok({ accessToken: "login-token" }))),
    },
    clock: { now: () => options.nowMs ?? FIRST_RUN_MS },
    mapi: { connect: vi.fn((_access: Readonly<{ token: string; envId: string }>) => source) },
    files: fs.fileAccess,
  } satisfies SnapshotEffects;
  return { effects, fs, source };
};

const input = (overrides: Partial<SnapshotInput> = {}): SnapshotInput => ({
  path: ROOT,
  envId: ENV_ID,
  shouldReplaceEnvironment: false,
  cliVersion: "1.5.0",
  ...overrides,
});

const ALL_FILES = [
  "assetFolders.json",
  "collections.json",
  "contentTypeSnippets.json",
  "contentTypes.json",
  "languages.json",
  "livePreview.json",
  "metadata.json",
  "spaces.json",
  "taxonomyGroups.json",
  "workflows.json",
].sort(byName);

const metadataOf = (
  fields: Readonly<{ envId?: string; entities?: ReadonlyArray<SnapshotKind>; nowMs?: number }> = {},
) =>
  snapshotFileText({
    formatVersion: "1.0",
    generatedAt: new Date(fields.nowMs ?? FIRST_RUN_MS).toISOString(),
    generatedWithVersion: "1.5.0",
    generatedFromEnvironmentId: fields.envId ?? ENV_ID,
    entities: fields.entities ?? snapshotKinds,
  });

/** The folder a first run against ENVIRONMENT leaves. */
const firstRunFiles = async (): Promise<Readonly<Record<string, string>>> => {
  const { effects, fs } = fakeEffects();
  assertOk(await snapshot(effects, input()));
  return fs.snapshot();
};

const expectNothingWritten = (effects: ReturnType<typeof fakeEffects>["effects"]) => {
  expect(effects.files.writeText).not.toHaveBeenCalled();
  expect(effects.files.removeFile).not.toHaveBeenCalled();
  expect(effects.files.makeDir).not.toHaveBeenCalled();
};

describe("snapshot", () => {
  it("writes every kind into a missing folder, metadata.json first", async () => {
    const { effects, fs } = fakeEffects();

    const result = await snapshot(effects, input());

    assertOk(result);
    expect(result.value).toMatchObject({
      metadata: metadataOf(),
      written: 10,
      deleted: 0,
      unchanged: 0,
      leftOut: [],
    });
    expect(fs.names()).toEqual(ALL_FILES);
    expect(fs.read("metadata.json")).toBe(metadataOf());
    expect(fs.read("collections.json")).toBe(
      snapshotFileText([{ codename: "default", name: "Default" }]),
    );
    expect(fs.read("spaces.json")).toContain('"codename": "home"');
    expect(effects.files.writeText.mock.calls[0]?.[0]).toBe(join(ROOT, "metadata.json"));
    expect(effects.mapi.connect).toHaveBeenCalledWith({ token: "login-token", envId: ENV_ID });
  });

  it("writes nothing when the environment didn't change, metadata.json included", async () => {
    const { effects, fs } = fakeEffects({ files: await firstRunFiles(), nowMs: SECOND_RUN_MS });

    const result = await snapshot(effects, input());

    assertOk(result);
    expect(result.value).toMatchObject({ metadata: metadataOf(), written: 0, unchanged: 10 });
    expectNothingWritten(effects);
    expect(fs.read("metadata.json")).toBe(metadataOf());
  });

  it("writes a changed file and stamps metadata.json again, leaving the rest alone", async () => {
    const { effects, fs } = fakeEffects({
      files: await firstRunFiles(),
      nowMs: SECOND_RUN_MS,
      environment: { data: { contentTypes: [ARTICLE, PAGE] } },
    });

    const result = await snapshot(effects, input());

    assertOk(result);
    expect(result.value).toMatchObject({ written: 2, deleted: 0, unchanged: 8 });
    expect(effects.files.writeText.mock.calls.map(([path]) => basename(path))).toEqual([
      "metadata.json",
      "contentTypes.json",
    ]);
    expect(fs.read("metadata.json")).toBe(metadataOf({ nowMs: SECOND_RUN_MS }));
    expect(fs.read("contentTypes.json")).toContain('"codename": "page"');
  });

  it("rewrites a data-ops snapshot, moving webSpotlight.json to livePreview.json", async () => {
    const { "livePreview.json": _livePreview, ...files } = await firstRunFiles();
    const { effects, fs } = fakeEffects({
      files: {
        ...files,
        "metadata.json": snapshotFileText({
          generatedAt: "2026-12-09T11:52:08.993Z",
          generatedWithVersion: "2.8.2",
          generatedFromEnvironmentId: ENV_ID,
        }),
        "webSpotlight.json": snapshotFileText({ status: "enabled" }),
      },
    });

    const result = await snapshot(effects, input());

    assertOk(result);
    expect(result.value).toMatchObject({ written: 2, deleted: 1 });
    expect(fs.names()).toEqual(ALL_FILES);
    expect(fs.read("metadata.json")).toBe(metadataOf());
  });

  it("leaves files that aren't snapshot files alone", async () => {
    const { effects, fs } = fakeEffects({
      files: { ...(await firstRunFiles()), "README.md": "# Our content model" },
    });

    assertOk(await snapshot(effects, input()));

    expect(fs.read("README.md")).toBe("# Our content model");
    expect(effects.files.removeFile).not.toHaveBeenCalled();
  });

  it("records the environment id in lowercase", async () => {
    const { effects, fs } = fakeEffects();

    assertOk(await snapshot(effects, input({ envId: "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE" })));

    expect(fs.read("metadata.json")).toBe(
      metadataOf({ envId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" }),
    );
  });

  it("looks up the items and assets the content model points to", async () => {
    const { effects, source } = fakeEffects();

    assertOk(await snapshot(effects, input()));

    expect(source.readItems).toHaveBeenCalledWith([HOME_ID]);
    expect(source.readAssets).toHaveBeenCalledWith([]);
  });

  it.each([
    { name: "a server error", error: { kind: "http", status: 500 } },
    { name: "a transport failure", error: { kind: "transport", message: "socket hang up" } },
  ] as const)("writes and deletes nothing when a kind's read fails with $name", async ({
    error,
  }) => {
    const { effects } = fakeEffects({
      files: await firstRunFiles(),
      environment: { failures: { languages: error } },
    });

    const result = await snapshot(effects, input());

    expect(result).toEqual(
      err({ kind: "read-failed", target: "languages", error, authSource: "login" }),
    );
    expectNothingWritten(effects);
  });

  it.each([
    { name: "a 403", error: FORBIDDEN },
    { name: "a server error", error: { kind: "http", status: 500 } },
  ] as const)("fails when the item lookup gets $name, writing nothing", async ({ error }) => {
    const { effects } = fakeEffects({ environment: { itemsFailure: error } });

    const result = await snapshot(effects, input());

    expect(result).toEqual(
      err({ kind: "read-failed", target: "referenced-items", error, authSource: "login" }),
    );
    expectNothingWritten(effects);
  });

  it("fails when a space's root item is missing, writing nothing", async () => {
    const { effects } = fakeEffects({ environment: { items: [] } });

    const result = await snapshot(effects, input());

    expect(result).toMatchObject(err({ kind: "conversion-failed" }));
    expectNothingWritten(effects);
  });

  describe("kinds the credential can't read", () => {
    it("leaves a best-effort kind out of a new folder and out of metadata.json", async () => {
      const { effects, fs } = fakeEffects({
        environment: { failures: { languages: FORBIDDEN } },
      });

      const result = await snapshot(effects, input());

      assertOk(result);
      expect(result.value.leftOut).toEqual([{ kind: "languages", cause: "forbidden" }]);
      expect(fs.read("languages.json")).toBeUndefined();
      expect(fs.read("metadata.json")).toBe(
        metadataOf({ entities: snapshotKinds.filter((kind) => kind !== "languages") }),
      );
    });

    it("leaves out the kinds that refer to a refused one", async () => {
      const { effects, fs } = fakeEffects({
        environment: { failures: { collections: FORBIDDEN } },
      });

      const result = await snapshot(effects, input());

      assertOk(result);
      expect(result.value.leftOut.map(({ kind }) => kind)).toEqual([
        "collections",
        "spaces",
        "workflows",
      ]);
      expect(fs.read("spaces.json")).toBeUndefined();
      expect(fs.read("workflows.json")).toBeUndefined();
    });

    it("fails on a best-effort kind the folder holds, writing and deleting nothing", async () => {
      const { effects } = fakeEffects({
        files: await firstRunFiles(),
        environment: { failures: { workflows: FORBIDDEN } },
      });

      const result = await snapshot(effects, input());

      expect(result).toEqual(
        err({
          kind: "held-left-out",
          leftOut: [{ kind: "workflows", cause: "forbidden" }],
          authSource: "login",
        }),
      );
      expectNothingWritten(effects);
    });

    it("fails on a required kind, even in a new folder", async () => {
      const { effects } = fakeEffects({
        environment: { failures: { taxonomies: FORBIDDEN } },
      });

      const result = await snapshot(effects, input());

      expect(result).toMatchObject(err({ kind: "required-forbidden", kinds: ["taxonomies"] }));
      expectNothingWritten(effects);
    });
  });

  describe("one folder, one environment", () => {
    it("stops at another environment's snapshot without reading anything", async () => {
      const { effects } = fakeEffects({ files: await firstRunFiles() });

      const result = await snapshot(effects, input({ envId: OTHER_ENV_ID }));

      expect(result).toEqual(
        err({ kind: "other-environment", folderEnvId: ENV_ID, envId: OTHER_ENV_ID }),
      );
      expect(effects.mapi.connect).not.toHaveBeenCalled();
      expectNothingWritten(effects);
    });

    it("replaces another environment's snapshot on request, its unreadable kinds included", async () => {
      const { effects, fs } = fakeEffects({
        files: await firstRunFiles(),
        environment: { failures: { languages: FORBIDDEN } },
      });

      const result = await snapshot(
        effects,
        input({ envId: OTHER_ENV_ID, shouldReplaceEnvironment: true }),
      );

      assertOk(result);
      expect(result.value).toMatchObject({ deleted: 1 });
      expect(fs.read("languages.json")).toBeUndefined();
      expect(fs.read("metadata.json")).toBe(
        metadataOf({
          envId: OTHER_ENV_ID,
          entities: snapshotKinds.filter((kind) => kind !== "languages"),
        }),
      );
    });
  });

  it("refuses a folder that isn't a snapshot without reading anything", async () => {
    const { effects } = fakeEffects({ files: { "package.json": "{}" } });

    const result = await snapshot(effects, input());

    expect(result).toEqual(err({ kind: "refused-target", reason: "has-other-files" }));
    expect(effects.mapi.connect).not.toHaveBeenCalled();
    expectNothingWritten(effects);
  });

  it("reads nothing without an environment", async () => {
    const { effects } = fakeEffects();

    const result = await snapshot(effects, input({ envId: undefined }));

    expect(result).toEqual(err({ kind: "missing-env-id" }));
    expect(effects.mapi.connect).not.toHaveBeenCalled();
  });

  it("uses a supplied key without touching the login session", async () => {
    const { effects } = fakeEffects();

    const result = await snapshot(effects, input({ mapiKey: "secret" }));

    assertOk(result);
    expect(result.value.authSource).toBe("mapi-key");
    expect(effects.session.tokens).not.toHaveBeenCalled();
    expect(effects.mapi.connect).toHaveBeenCalledWith({ token: "secret", envId: ENV_ID });
  });
});
