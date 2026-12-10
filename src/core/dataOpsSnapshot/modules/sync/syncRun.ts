// Trimmed copy of data-ops' src/modules/sync/syncRun.ts: only the entity types the snapshot code imports.
import type { Expect } from "../../utils/types.js";
import type { SyncEntityChoice } from "./constants/entities.js";
import type {
  AssetFolderSyncModel,
  CollectionSyncModel,
  ContentTypeSnippetsSyncModel,
  ContentTypeSyncModel,
  LanguageSyncModel,
  SpaceSyncModel,
  TaxonomySyncModel,
  WorkflowSyncModel,
} from "./types/syncModel.js";

// biome-ignore lint/suspicious/noExplicitAny: The entity is in contravariant position and we need to allow all types so unknown is not possible and the only alternative is any
type ExpectedSyncEntities = Record<SyncEntityChoice, ((entity: any) => boolean) | boolean>;

export type SyncEntities = Partial<
  Expect<
    ExpectedSyncEntities,
    {
      contentTypes: (type: ContentTypeSyncModel) => boolean;
      contentTypeSnippets: (snippet: ContentTypeSnippetsSyncModel) => boolean;
      taxonomies: (taxonomy: TaxonomySyncModel) => boolean;
      assetFolders: (assetFolder: AssetFolderSyncModel) => boolean;
      collections: (collection: CollectionSyncModel) => boolean;
      spaces: (space: SpaceSyncModel) => boolean;
      languages: (language: LanguageSyncModel) => boolean;
      workflows: (workflow: WorkflowSyncModel) => boolean;
      livePreview: boolean;
      /** @deprecated Use `livePreview` instead. The alias is normalized to `livePreview` internally and will be removed in a future major version. */
      webSpotlight: boolean;
    }
  >
>;

export type SyncEntitiesInternal = Omit<SyncEntities, "webSpotlight">;
