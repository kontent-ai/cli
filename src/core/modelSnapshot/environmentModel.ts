import type { EnvironmentModel } from "../dataOpsSnapshot/modules/sync/generateSyncModel.js";
import { getRequiredIds } from "../dataOpsSnapshot/modules/sync/utils/contentTypeHelpers.js";
import { notNullOrUndefined } from "../dataOpsSnapshot/utils/typeguards.js";
import type { KindData, SnapshotKind } from "./kinds.js";

/** The entities of the captured kinds. A kind left out has none. */
export type CapturedData = { readonly [Kind in SnapshotKind]?: KindData[Kind] | undefined };

export type ReferencedIds = Readonly<{
  assetIds: ReadonlyArray<string>;
  itemIds: ReadonlyArray<string>;
}>;

/**
 * The assets and items the model points to, which the snapshot names by codename: default values
 * of asset, linked items and subpages elements, links and assets in guidelines, and the spaces'
 * root items. Found as data-ops' `fetchModel` finds them.
 */
export const referencedIds = (data: CapturedData): ReferencedIds => {
  const ids = [...(data.contentTypes ?? []), ...(data.contentTypeSnippets ?? [])].reduce<{
    assetIds: ReadonlySet<string>;
    itemIds: ReadonlySet<string>;
  }>(
    (previous, type) => {
      const required = getRequiredIds(type.elements);
      return {
        assetIds: new Set([...previous.assetIds, ...required.assetIds]),
        itemIds: new Set([...previous.itemIds, ...required.itemIds]),
      };
    },
    {
      assetIds: new Set(),
      itemIds: new Set(
        (data.spaces ?? []).map((space) => space.root_item?.id).filter(notNullOrUndefined),
      ),
    },
  );
  return { assetIds: [...ids.assetIds], itemIds: [...ids.itemIds] };
};

export type ReferencedEntities = Readonly<{
  assets: EnvironmentModel["assets"];
  items: EnvironmentModel["items"];
}>;

/** What data-ops' conversion takes, with what `fetchModel` puts in for a kind it didn't fetch. */
export const assembleEnvironmentModel = (
  data: CapturedData,
  referenced: ReferencedEntities,
): EnvironmentModel => ({
  contentTypes: data.contentTypes ?? [],
  contentTypeSnippets: data.contentTypeSnippets ?? [],
  taxonomyGroups: data.taxonomies ?? [],
  collections: data.collections ?? [],
  livePreview: data.livePreview ?? { status: "disabled" },
  spaces: data.spaces ?? [],
  assets: referenced.assets,
  items: referenced.items,
  assetFolders: data.assetFolders ?? [],
  languages: data.languages ?? [],
  workflows: data.workflows ?? [],
});
