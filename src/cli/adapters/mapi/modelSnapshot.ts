import {
  fetchAssetFolders,
  fetchCollections,
  fetchContentTypeSnippets,
  fetchContentTypes,
  fetchLanguages,
  fetchLivePreview,
  fetchRequiredAssets,
  fetchRequiredContentItems,
  fetchSpaces,
  fetchTaxonomies,
  fetchWorkflows,
} from "../../../core/dataOpsSnapshot/modules/sync/utils/fetchers.js";
import { type Result, tryAsync } from "../../../core/lib/result.js";
import type { ReferencedEntities } from "../../../core/modelSnapshot/environmentModel.js";
import type { KindData, SnapshotKind } from "../../../core/modelSnapshot/kinds.js";
import { createMapiClient, type MapiClient } from "./client.js";
import { mapiErrorMessage, mapiErrorStatus } from "./error.js";

export type MapiReadError =
  | Readonly<{ kind: "http"; status: number }>
  | Readonly<{ kind: "transport"; message: string }>;

export type KindReads = { readonly [Kind in SnapshotKind]: Result<KindData[Kind], MapiReadError> };

/** Reads through data-ops' own fetchers, so the snapshot sees what `data-ops sync snapshot` sees. */
export type ModelSnapshotSource = Readonly<{
  /** Every kind, in parallel. */
  readKinds: () => Promise<KindReads>;
  /** One request per asset, one after another, as data-ops makes them. A deleted asset is left out. */
  readAssets: (
    ids: ReadonlyArray<string>,
  ) => Promise<Result<ReferencedEntities["assets"], MapiReadError>>;
  /** One request per item, one after another, as data-ops makes them. A deleted item is left out. */
  readItems: (
    ids: ReadonlyArray<string>,
  ) => Promise<Result<ReferencedEntities["items"], MapiReadError>>;
}>;

export type ModelSnapshotApi = Readonly<{
  connect: (access: Readonly<{ token: string; envId: string }>) => ModelSnapshotSource;
}>;

export const createModelSnapshotApi = (baseUrl: string): ModelSnapshotApi => ({
  connect: ({ token, envId }) =>
    createModelSnapshotSource(createMapiClient({ token, envId, baseUrl })),
});

export const createModelSnapshotSource = (client: MapiClient): ModelSnapshotSource => ({
  readKinds: async () => {
    const [
      contentTypes,
      contentTypeSnippets,
      taxonomies,
      collections,
      assetFolders,
      spaces,
      languages,
      livePreview,
      workflows,
    ] = await Promise.all([
      // data-ops casts the same way: the SDK types elements more narrowly than the API sends them.
      read(async () => (await fetchContentTypes(client)) as unknown as KindData["contentTypes"]),
      read(
        async () =>
          (await fetchContentTypeSnippets(client)) as unknown as KindData["contentTypeSnippets"],
      ),
      read(async () => fetchTaxonomies(client)),
      read(async () => fetchCollections(client)),
      read(async () => fetchAssetFolders(client)),
      read(async () => fetchSpaces(client)),
      read(async () => fetchLanguages(client)),
      read(async () => fetchLivePreview(client)),
      read(async () => fetchWorkflows(client)),
    ]);
    return {
      contentTypes,
      contentTypeSnippets,
      taxonomies,
      collections,
      assetFolders,
      spaces,
      languages,
      livePreview,
      workflows,
    };
  },
  readAssets: async (ids) => read(async () => fetchRequiredAssets(client, ids)),
  readItems: async (ids) => read(async () => fetchRequiredContentItems(client, ids)),
});

const read = async <T>(fetch: () => Promise<T>): Promise<Result<T, MapiReadError>> =>
  tryAsync(fetch, toReadError);

const toReadError = (cause: unknown): MapiReadError => {
  const simplified = simplifiedError(cause);
  const status = mapiErrorStatus(cause) ?? simplified?.status;
  if (status !== undefined) {
    return { kind: "http", status };
  }
  return {
    kind: "transport",
    message: simplified === undefined ? mapiErrorMessage(cause) : describeSimplified(simplified),
  };
};

type SimplifiedError = Readonly<{
  status?: number | undefined;
  method?: string | undefined;
  url?: string | undefined;
  code?: string | undefined;
}>;

/**
 * data-ops' lookups throw a failed axios request as a plain object (`simplifyAxiosErrors`).
 * Only these fields are read: the object also holds the request headers, token included.
 */
const simplifiedError = (cause: unknown): SimplifiedError | undefined => {
  if (typeof cause !== "object" || cause === null || cause instanceof Error) {
    return undefined;
  }
  if (!("requestHeaders" in cause)) {
    return undefined;
  }
  const fields = cause as Readonly<Record<string, unknown>>;
  return {
    status: typeof fields.status === "number" ? fields.status : undefined,
    method: typeof fields.method === "string" ? fields.method.toUpperCase() : undefined,
    url: typeof fields.url === "string" ? fields.url : undefined,
    code: typeof fields.code === "string" ? fields.code : undefined,
  };
};

const describeSimplified = (error: SimplifiedError): string =>
  `${[error.method, error.url].filter((part) => part !== undefined).join(" ")} failed: ${error.code ?? "no response"}`;
