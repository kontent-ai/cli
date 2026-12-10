import { z } from "zod/mini";
import { isGuid } from "../lib/guid.js";
import { fromNullable, isSome, none, type Option, some } from "../lib/option.js";
import { fromThrowable, isErr } from "../lib/result.js";
import type { SnapshotKind } from "./kinds.js";

export const metadataFileName = "metadata.json";

export const snapshotFormatVersion = "1.0";

/** The fields of `metadata.json` that say what a snapshot holds. A change to any of them rewrites the file. */
export type MetadataContent = Readonly<{
  formatVersion: string;
  generatedFromEnvironmentId: string;
  /** The kinds the snapshot holds, in the order of `snapshotKinds`. */
  entities: ReadonlyArray<SnapshotKind>;
}>;

/** Who wrote the snapshot and when. These change only when the snapshot's content does. */
export type MetadataStamp = Readonly<{ nowMs: number; generatedWithVersion: string }>;

export const buildMetadataContent = (
  envId: string,
  entities: ReadonlyArray<SnapshotKind>,
): MetadataContent => ({
  formatVersion: snapshotFormatVersion,
  generatedFromEnvironmentId: envId.toLowerCase(),
  entities,
});

/** `metadata.json`, keeping data-ops' camelCase keys. */
export const buildMetadata = (content: MetadataContent, stamp: MetadataStamp) => ({
  formatVersion: content.formatVersion,
  generatedAt: new Date(stamp.nowMs).toISOString(),
  generatedWithVersion: stamp.generatedWithVersion,
  generatedFromEnvironmentId: content.generatedFromEnvironmentId,
  entities: content.entities,
});

/**
 * What an existing `metadata.json` says. data-ops 2.8 writes neither `formatVersion` nor
 * `entities`, so both are optional; a GUID in `generatedFromEnvironmentId` is what marks a
 * snapshot's metadata.
 */
export type ExistingMetadata = Readonly<{
  formatVersion: Option<string>;
  generatedFromEnvironmentId: string;
  entities: Option<ReadonlyArray<string>>;
}>;

const existingMetadataSchema = z.object({
  formatVersion: z.optional(z.string()),
  generatedFromEnvironmentId: z.string().check(z.refine(isGuid)),
  entities: z.optional(z.array(z.string())),
});

/** None when the text isn't a snapshot's metadata, such as some other tool's `metadata.json`. */
export const parseExistingMetadata = (text: string): Option<ExistingMetadata> => {
  const json = fromThrowable(
    (): unknown => JSON.parse(text),
    () => undefined,
  );
  if (isErr(json)) {
    return none;
  }
  const parsed = existingMetadataSchema.safeParse(json.value);
  if (!parsed.success) {
    return none;
  }
  return some({
    formatVersion: fromNullable(parsed.data.formatVersion),
    generatedFromEnvironmentId: parsed.data.generatedFromEnvironmentId,
    entities: fromNullable(parsed.data.entities),
  });
};

/** Whether an existing `metadata.json` already says what the new snapshot holds. */
export const hasSameContent = (existing: ExistingMetadata, next: MetadataContent): boolean =>
  isSome(existing.formatVersion) &&
  existing.formatVersion.value === next.formatVersion &&
  existing.generatedFromEnvironmentId === next.generatedFromEnvironmentId &&
  isSome(existing.entities) &&
  existing.entities.value.length === next.entities.length &&
  existing.entities.value.every((entity, index) => entity === next.entities[index]);
