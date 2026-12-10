import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createModelSnapshotApi } from "../../src/cli/adapters/mapi/modelSnapshot.js";
import { assertErr, assertOk } from "../helpers/assertResult.js";

// Real axios against a local server: the management-sdk has no transport seam of its own.
const servers: Server[] = [];

afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

const ENV_ID = "11111111-2222-3333-4444-555555555555";
const TOKEN = "secret-token-never-printed";
const HOME_ID = "17e30000-0000-4000-8000-000000000001";
const DELETED_ID = "17e30000-0000-4000-8000-0000000000dd";
const LAST_PAGE = { continuation_token: null, next_page: null };

type Reply = Readonly<{ status: number; body: unknown }>;

const ok = (body: unknown): Reply => ({ status: 200, body });

/** A Management API answer with an error code, which the SDK wraps in its own error. */
const kontentError = (status: number, errorCode: number): Reply => ({
  status,
  body: { request_id: "r1", error_code: errorCode, message: `Error ${errorCode}` },
});

const LISTINGS: Readonly<Record<string, Reply>> = {
  types: ok({ types: [], pagination: LAST_PAGE }),
  snippets: ok({ snippets: [], pagination: LAST_PAGE }),
  taxonomies: ok({ taxonomies: [], pagination: LAST_PAGE }),
  collections: ok({ collections: [], last_modified: "2026-01-01T00:00:00Z" }),
  folders: ok({ folders: [], last_modified: "2026-01-01T00:00:00Z" }),
  spaces: ok([]),
  languages: ok({ languages: [], pagination: LAST_PAGE }),
  "live-preview-configuration": ok({ status: "enabled", preview_url_patterns: [] }),
  workflows: ok([]),
};

const listen = async (
  reply: (path: string) => Reply,
): Promise<Readonly<{ baseUrl: string; requests: IncomingMessage[] }>> => {
  const requests: IncomingMessage[] = [];
  const server = createServer((request, response) => {
    requests.push(request);
    const { status, body } = reply(new URL(request.url ?? "/", "http://localhost").pathname);
    response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  });
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  return { baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, requests };
};

const HOME = {
  id: HOME_ID,
  codename: "home",
  name: "Home",
  type: { id: "7a1b6c2e-0d4f-4b8a-9c3e-1f2a3b4c5d01" },
  collection: { id: "00000000-0000-0000-0000-000000000000" },
  sitemap_locations: [],
  spaces: [],
  last_modified: "2026-11-02T08:00:00.0000000Z",
};

const listingFor = (path: string): Reply =>
  LISTINGS[path.split("/").at(-1) ?? ""] ?? { status: 404, body: { message: "no route" } };

const connect = (baseUrl: string) =>
  createModelSnapshotApi(baseUrl).connect({ token: TOKEN, envId: ENV_ID });

describe("createModelSnapshotApi", () => {
  it("reads every kind with the token, through data-ops' fetchers", async () => {
    const { baseUrl, requests } = await listen(listingFor);

    const reads = await connect(baseUrl).readKinds();

    expect(Object.values(reads).map(({ kind }) => kind)).toEqual(Array(9).fill("ok"));
    expect(reads.livePreview).toEqual({
      kind: "ok",
      value: { status: "enabled", preview_url_patterns: [] },
    });
    expect(requests).toHaveLength(9);
    expect(requests.every((r) => r.headers.authorization === `bearer ${TOKEN}`)).toBe(true);
  });

  it("tells a refused kind by its status and reads the others", async () => {
    const { baseUrl } = await listen((path) =>
      path.endsWith("/workflows") ? kontentError(403, 7) : listingFor(path),
    );

    const reads = await connect(baseUrl).readKinds();

    expect(reads.workflows).toEqual({ kind: "err", error: { kind: "http", status: 403 } });
    assertOk(reads.contentTypes);
  });

  it("tells a status the SDK doesn't wrap, an answer without an error code", async () => {
    const { baseUrl } = await listen((path) =>
      path.endsWith("/types") ? { status: 403, body: "Forbidden" } : listingFor(path),
    );

    const reads = await connect(baseUrl).readKinds();

    expect(reads.contentTypes).toEqual({ kind: "err", error: { kind: "http", status: 403 } });
  });

  it("leaves a deleted item out of the lookup, as data-ops does", async () => {
    const { baseUrl } = await listen((path) =>
      path.endsWith(`/items/${HOME_ID}`) ? ok(HOME) : kontentError(404, 100),
    );

    const items = await connect(baseUrl).readItems([HOME_ID, DELETED_ID]);

    expect(items).toEqual({ kind: "ok", value: [HOME] });
  });

  it.each([
    { name: "an answer with an error code", reply: kontentError(403, 7) },
    { name: "an answer without one", reply: { status: 403, body: "Forbidden" } },
  ])("fails an item lookup refused with $name, keeping the token out of the error", async ({
    reply,
  }) => {
    const { baseUrl } = await listen(() => reply);

    const items = await connect(baseUrl).readItems([HOME_ID]);

    assertErr(items);
    expect(items.error).toEqual({ kind: "http", status: 403 });
    expect(JSON.stringify(items.error)).not.toContain(TOKEN);
  });

  it("fails an asset lookup on a server error", async () => {
    const { baseUrl } = await listen(() => ({ status: 400, body: "Bad request" }));

    const assets = await connect(baseUrl).readAssets(["a55e7000-0000-4000-8000-000000000001"]);

    expect(assets).toEqual({ kind: "err", error: { kind: "http", status: 400 } });
  });

  it("describes a lookup that got no answer by its request, never its headers", async () => {
    const baseUrl = "http://127.0.0.1:9";

    const items = await connect(baseUrl).readItems([HOME_ID]);

    assertErr(items);
    expect(items.error).toMatchObject({ kind: "transport" });
    expect(JSON.stringify(items.error)).toContain(`/items/${HOME_ID}`);
    expect(JSON.stringify(items.error)).not.toContain(TOKEN);
  });
});
