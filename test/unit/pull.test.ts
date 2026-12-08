import { basename, dirname, join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { RawResponse } from "../../src/cli/adapters/http/rawClient.js";
import {
  type PullEffects,
  type PullInput,
  pull,
} from "../../src/cli/commands/model/pull/runPull.js";
import type { Logger } from "../../src/cli/log.js";
import { contentModelFileText } from "../../src/core/contentModel/fileText.js";
import { contentModelKinds } from "../../src/core/contentModel/kinds.js";
import { buildContentModelManifest } from "../../src/core/contentModel/manifest.js";
import { fromNullable, none, some } from "../../src/core/lib/option.js";
import { err, ok } from "../../src/core/lib/result.js";
import { assertOk } from "../helpers/assertResult.js";

const ENV_ID = "11111111-2222-3333-4444-555555555555";
const OTHER_ENV_ID = "99999999-8888-7777-6666-555555555555";
const LANGUAGE_ID = "6e3c0c8a-2d4b-4f53-9c1e-0a7b5d9e2f11";
const ROOT = "content-model";
const LAST_PAGE = { continuation_token: null, next_page: null };

const ENVIRONMENT = { id: ENV_ID, name: "Site", environment: "Production", is_production: true };
const ARTICLE = { id: "a1", codename: "article", name: "Article" };
const PAGE = { id: "p1", codename: "page", name: "Page" };
const LANGUAGE = { id: LANGUAGE_ID, codename: "default", name: "Default" };
const COLLECTION = { id: "c1", codename: "default", name: "Default" };
const WORKFLOW = { id: "w1", codename: "default", name: "Default" };

const response = (payload: RawResponse["payload"], status = 200): RawResponse => ({
  status,
  statusText: status === 200 ? "OK" : "Error",
  responseHeaders: [],
  payload,
});

const listing = (key: string, entities: ReadonlyArray<object>, pagination: object = LAST_PAGE) =>
  response({ [key]: [...entities], pagination } as RawResponse["payload"]);

/** Each endpoint's pages, keyed by the last segment of its path ("" for the environment). */
type Pages = Readonly<Record<string, ReadonlyArray<RawResponse | string>>>;

const DEFAULT_PAGES: Pages = {
  "": [response(ENVIRONMENT)],
  types: [listing("types", [ARTICLE])],
  snippets: [listing("snippets", [])],
  taxonomies: [listing("taxonomies", [])],
  languages: [listing("languages", [LANGUAGE])],
  collections: [response({ collections: [COLLECTION], last_modified: "2026-01-01" })],
  workflows: [response([WORKFLOW])],
};

const endpointKey = (url: URL): string => {
  const segments = url.pathname.split("/");
  const last = segments.at(-1) ?? "";
  return last === ENV_ID ? "" : last;
};

const fakeMapi = (pages: Pages) => ({
  pages: vi.fn(async function* (request: Readonly<{ url: URL }>, _token: string | undefined) {
    yield* (pages[endpointKey(request.url)] ?? []).map((page) =>
      typeof page === "string" ? err(page) : ok(page),
    );
  }),
});

/** A folder tree in memory: file paths to text, plus the folders that exist. */
const memoryFiles = (initial: Readonly<Record<string, string>>) => {
  const texts = new Map(Object.entries(initial).map(([path, text]) => [join(ROOT, path), text]));
  const folders = new Set([...texts.keys()].flatMap((path) => [dirname(path), ROOT]));
  const children = (dir: string) =>
    [...new Set([...texts.keys(), ...folders])]
      .filter((path) => path !== dir && dirname(path) === dir)
      .map((path) => basename(path));

  const fileAccess = {
    entries: vi.fn((dir: string) =>
      Promise.resolve(ok(folders.has(dir) ? some(children(dir)) : none)),
    ),
    readText: vi.fn((path: string) => Promise.resolve(ok(fromNullable(texts.get(path))))),
    writeText: vi.fn((path: string, text: string) => {
      texts.set(path, text);
      return Promise.resolve(ok(undefined));
    }),
    makeDir: vi.fn((dir: string) => {
      folders.add(dir);
      return Promise.resolve(ok(undefined));
    }),
    removeFile: vi.fn((path: string) => {
      texts.delete(path);
      return Promise.resolve(ok(undefined));
    }),
  } satisfies PullEffects["files"];

  const read = (path: string) => texts.get(join(ROOT, path));
  return { fileAccess, read, paths: () => [...texts.keys()].sort() };
};

const fakeLogger: Logger = { info: () => {}, warning: () => {}, error: () => {}, isVerbose: false };

const fakeEffects = (
  options: Readonly<{ pages?: Pages; files?: Readonly<Record<string, string>> }> = {},
) => {
  const fs = memoryFiles(options.files ?? {});
  const effects = {
    logger: fakeLogger,
    config: { read: vi.fn(() => Promise.resolve({ envId: undefined })) },
    session: { tokens: vi.fn(() => Promise.resolve(ok({ accessToken: "login-token" }))) },
    mapi: fakeMapi(options.pages ?? DEFAULT_PAGES),
    files: fs.fileAccess,
  } satisfies PullEffects;
  return { effects, fs };
};

const input = (overrides: Partial<PullInput> = {}): PullInput => ({
  path: ROOT,
  baseUrl: "https://manage.test/v2",
  envId: ENV_ID,
  shouldReplaceEnvironment: false,
  ...overrides,
});

const ALL_KINDS = contentModelKinds.map(({ name }) => name);
const manifestOf = (envId: string, kinds: ReadonlyArray<string> = ALL_KINDS) =>
  contentModelFileText(buildContentModelManifest(envId, kinds));
const MANIFEST = manifestOf(ENV_ID);
const FORBIDDEN = response({ message: "Forbidden" }, 403);

/** What a first run against DEFAULT_PAGES writes, relative to the content model folder. */
const FULL_CONTENT_MODEL = {
  "manifest.json": MANIFEST,
  "environment.json": contentModelFileText(ENVIRONMENT),
  "types/article.json": contentModelFileText(ARTICLE),
  [`languages/${LANGUAGE_ID}.json`]: contentModelFileText(LANGUAGE),
  "collections/default.json": contentModelFileText(COLLECTION),
  "workflows/default.json": contentModelFileText(WORKFLOW),
};

describe("pull", () => {
  it("writes a whole content model into a missing folder, the manifest first", async () => {
    const { effects, fs } = fakeEffects();

    const result = await pull(effects, input());

    assertOk(result);
    expect(result.value).toMatchObject({ manifest: MANIFEST, written: 6, deleted: 0 });
    expect(fs.paths()).toEqual(
      Object.keys(FULL_CONTENT_MODEL)
        .map((p) => join(ROOT, p))
        .sort(),
    );
    expect(fs.read("types/article.json")).toBe(contentModelFileText(ARTICLE));
    expect(effects.files.writeText.mock.calls[0]?.[0]).toBe(join(ROOT, "manifest.json"));
    expect(effects.mapi.pages.mock.calls.every(([, token]) => token === "login-token")).toBe(true);
  });

  it("writes nothing when the environment didn't change", async () => {
    const { effects } = fakeEffects({ files: FULL_CONTENT_MODEL });

    const result = await pull(effects, input());

    assertOk(result);
    expect(result.value).toMatchObject({ written: 0, deleted: 0, unchanged: 6 });
    expect(effects.files.writeText).not.toHaveBeenCalled();
    expect(effects.files.removeFile).not.toHaveBeenCalled();
  });

  it("leaves json_parameters out, and a second run writes nothing", async () => {
    const picker = { id: "e1", codename: "picker", type: "custom", source_url: "https://p.test" };
    const pages = {
      ...DEFAULT_PAGES,
      types: [
        listing("types", [
          { ...ARTICLE, elements: [{ ...picker, json_parameters: '{"apiKey":"secret"}' }] },
        ]),
      ],
    };
    const trimmedArticle = contentModelFileText({ ...ARTICLE, elements: [picker] });
    const first = fakeEffects({ pages });

    const firstResult = await pull(first.effects, input());

    assertOk(firstResult);
    expect(firstResult.value.omittedJsonParameters).toBe(1);
    expect(first.fs.read("types/article.json")).toBe(trimmedArticle);

    const second = fakeEffects({
      pages,
      files: { ...FULL_CONTENT_MODEL, "types/article.json": trimmedArticle },
    });

    const secondResult = await pull(second.effects, input());

    assertOk(secondResult);
    expect(secondResult.value).toMatchObject({ written: 0, deleted: 0, omittedJsonParameters: 1 });
    expect(second.effects.files.writeText).not.toHaveBeenCalled();
  });

  it("writes a changed file and removes the file of a deleted entity", async () => {
    const { effects, fs } = fakeEffects({
      files: {
        ...FULL_CONTENT_MODEL,
        "types/article.json": contentModelFileText({ ...ARTICLE, name: "Old name" }),
        "types/page.json": contentModelFileText(PAGE),
      },
    });

    const result = await pull(effects, input());

    assertOk(result);
    expect(result.value).toMatchObject({ written: 1, deleted: 1 });
    expect(fs.read("types/article.json")).toBe(contentModelFileText(ARTICLE));
    expect(fs.read("types/page.json")).toBeUndefined();
  });

  it("leaves files that aren't content model files alone", async () => {
    const { effects, fs } = fakeEffects({
      files: { ...FULL_CONTENT_MODEL, "notes.md": "notes", "types/readme.txt": "readme" },
    });

    assertOk(await pull(effects, input()));
    expect(fs.read("notes.md")).toBe("notes");
    expect(fs.read("types/readme.txt")).toBe("readme");
  });

  it("collects every page of a paged kind", async () => {
    const { effects, fs } = fakeEffects({
      pages: {
        ...DEFAULT_PAGES,
        types: [
          listing("types", [ARTICLE], { continuation_token: "t2", next_page: "https://next" }),
          listing("types", [PAGE]),
        ],
      },
    });

    assertOk(await pull(effects, input()));
    expect(fs.read("types/article.json")).toBe(contentModelFileText(ARTICLE));
    expect(fs.read("types/page.json")).toBe(contentModelFileText(PAGE));
  });

  it("writes and deletes nothing when one request fails", async () => {
    const { effects } = fakeEffects({
      files: { ...FULL_CONTENT_MODEL, "types/page.json": contentModelFileText(PAGE) },
      pages: { ...DEFAULT_PAGES, workflows: [response({ message: "Server error" }, 500)] },
    });

    const result = await pull(effects, input());

    expect(result).toMatchObject(err({ kind: "http-failure", kindName: "workflows", status: 500 }));
    expect(effects.files.writeText).not.toHaveBeenCalled();
    expect(effects.files.removeFile).not.toHaveBeenCalled();
  });

  describe("kinds the credential can't read", () => {
    const withoutWorkflows = ALL_KINDS.filter((name) => name !== "workflows");

    it("leaves a best-effort kind out of a new folder and its manifest", async () => {
      const { effects, fs } = fakeEffects({ pages: { ...DEFAULT_PAGES, workflows: [FORBIDDEN] } });

      const result = await pull(effects, input());

      assertOk(result);
      expect(result.value).toMatchObject({
        manifest: manifestOf(ENV_ID, withoutWorkflows),
        leftOutKindNames: ["workflows"],
        written: 5,
      });
      expect(fs.read("manifest.json")).toBe(manifestOf(ENV_ID, withoutWorkflows));
      expect(fs.read("workflows/default.json")).toBeUndefined();
    });

    it("leaves a best-effort kind out of a folder that doesn't hold it, writing nothing new", async () => {
      const { "workflows/default.json": _, ...withoutWorkflowFiles } = FULL_CONTENT_MODEL;
      const { effects } = fakeEffects({
        files: { ...withoutWorkflowFiles, "manifest.json": manifestOf(ENV_ID, withoutWorkflows) },
        pages: { ...DEFAULT_PAGES, workflows: [FORBIDDEN] },
      });

      const result = await pull(effects, input());

      assertOk(result);
      expect(result.value).toMatchObject({ leftOutKindNames: ["workflows"], written: 0 });
      expect(effects.files.writeText).not.toHaveBeenCalled();
    });

    it("fails on a best-effort kind the folder holds, writing and deleting nothing", async () => {
      const { effects } = fakeEffects({
        files: FULL_CONTENT_MODEL,
        pages: { ...DEFAULT_PAGES, workflows: [FORBIDDEN] },
      });

      const result = await pull(effects, input());

      expect(result).toMatchObject(
        err({ kind: "forbidden-kinds", reason: "held", kindNames: ["workflows"] }),
      );
      expect(effects.files.writeText).not.toHaveBeenCalled();
      expect(effects.files.removeFile).not.toHaveBeenCalled();
    });

    it("fails on a required kind, even in a new folder", async () => {
      const { effects } = fakeEffects({ pages: { ...DEFAULT_PAGES, types: [FORBIDDEN] } });

      const result = await pull(effects, input());

      expect(result).toMatchObject(
        err({ kind: "forbidden-kinds", reason: "required", kindNames: ["types"] }),
      );
      expect(effects.files.writeText).not.toHaveBeenCalled();
    });
  });

  describe("one folder, one environment", () => {
    const OTHER_ENVIRONMENT_FOLDER = {
      ...FULL_CONTENT_MODEL,
      "manifest.json": manifestOf(OTHER_ENV_ID),
      "types/page.json": contentModelFileText(PAGE),
    };

    it("updates a folder pulled from the same environment", async () => {
      const { effects, fs } = fakeEffects({
        files: { ...FULL_CONTENT_MODEL, "types/page.json": contentModelFileText(PAGE) },
      });

      const result = await pull(effects, input());

      assertOk(result);
      expect(result.value).toMatchObject({ written: 0, deleted: 1 });
      expect(fs.read("types/page.json")).toBeUndefined();
    });

    it("stops at a folder pulled from another environment without fetching anything", async () => {
      const { effects } = fakeEffects({ files: OTHER_ENVIRONMENT_FOLDER });

      const result = await pull(effects, input());

      expect(result).toEqual(
        err({ kind: "other-environment", folderEnvId: OTHER_ENV_ID, envId: ENV_ID }),
      );
      expect(effects.mapi.pages).not.toHaveBeenCalled();
      expect(effects.files.writeText).not.toHaveBeenCalled();
    });

    it("replaces another environment's folder on request, its unreadable kinds included", async () => {
      const { effects, fs } = fakeEffects({
        files: OTHER_ENVIRONMENT_FOLDER,
        pages: { ...DEFAULT_PAGES, workflows: [FORBIDDEN] },
      });

      const result = await pull(effects, input({ shouldReplaceEnvironment: true }));

      assertOk(result);
      expect(result.value.leftOutKindNames).toEqual(["workflows"]);
      expect(fs.read("manifest.json")).toBe(
        manifestOf(
          ENV_ID,
          ALL_KINDS.filter((name) => name !== "workflows"),
        ),
      );
      expect(fs.read("types/page.json")).toBeUndefined();
      expect(fs.read("workflows/default.json")).toBeUndefined();
    });
  });

  it("writes and deletes nothing on a transport failure", async () => {
    const { effects } = fakeEffects({ pages: { ...DEFAULT_PAGES, types: ["socket hang up"] } });

    const result = await pull(effects, input());

    expect(result).toMatchObject(err({ kind: "transport", kindName: "types" }));
    expect(effects.files.writeText).not.toHaveBeenCalled();
  });

  it("refuses a folder that isn't a content model folder without fetching anything", async () => {
    const { effects } = fakeEffects({ files: { "package.json": "{}" } });

    const result = await pull(effects, input());

    expect(result).toEqual(err({ kind: "refused-target", reason: "has-other-files" }));
    expect(effects.mapi.pages).not.toHaveBeenCalled();
    expect(effects.files.writeText).not.toHaveBeenCalled();
  });

  it("fetches nothing without an environment", async () => {
    const { effects } = fakeEffects();

    const result = await pull(effects, input({ envId: undefined }));

    expect(result).toEqual(err({ kind: "missing-env-id" }));
    expect(effects.mapi.pages).not.toHaveBeenCalled();
  });

  it("uses a supplied key without touching the login session", async () => {
    const { effects } = fakeEffects();

    const result = await pull(effects, input({ mapiKey: "secret" }));

    assertOk(result);
    expect(result.value.authSource).toBe("mapi-key");
    expect(effects.session.tokens).not.toHaveBeenCalled();
    expect(effects.mapi.pages.mock.calls.every(([, token]) => token === "secret")).toBe(true);
  });
});
