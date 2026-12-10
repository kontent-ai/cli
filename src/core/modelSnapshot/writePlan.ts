import { filter, getOrElse, isSome, map, type Option } from "../lib/option.js";
import { snapshotFileText } from "./fileText.js";
import { isSnapshotFileName } from "./kinds.js";
import {
  buildMetadata,
  hasSameContent,
  type MetadataContent,
  type MetadataStamp,
  parseExistingMetadata,
} from "./metadata.js";
import type { SnapshotFile } from "./snapshotFiles.js";

export type SnapshotWritePlan = Readonly<{
  /**
   * The text of `metadata.json` after the run. When it changes, it's written before anything
   * else: an interrupted run then still leaves a folder the next run recognises as a snapshot.
   */
  metadata: Readonly<{ text: string; isChanged: boolean }>;
  /** Independent of each other, so they can be applied in parallel. */
  writes: ReadonlyArray<SnapshotFile>;
  deletes: ReadonlyArray<string>;
}>;

/**
 * Only what changed: an unchanged file stays untouched, modified time included, so build tools
 * that compare timestamps see no change. `metadata.json` gets a new `generatedAt` and
 * `generatedWithVersion` only when an entity file or what `metadata.json` says the snapshot holds
 * changed, so an unchanged environment gives no diff at all. Files that aren't snapshot files are
 * never deleted, whatever the caller passes in.
 */
export const planSnapshotWrite = (
  next: Readonly<{ files: ReadonlyArray<SnapshotFile>; metadata: MetadataContent }>,
  current: Readonly<{ files: ReadonlyArray<SnapshotFile>; metadataText: Option<string> }>,
  stamp: MetadataStamp,
): SnapshotWritePlan => {
  const currentFiles = current.files.filter((file) => isSnapshotFileName(file.name));
  const currentTexts = new Map(currentFiles.map((file) => [file.name, file.text]));
  const nextNames = new Set(next.files.map((file) => file.name));

  const writes = next.files.filter((file) => {
    const currentText = currentTexts.get(file.name);
    return currentText === undefined || !isSameText(currentText, file.text);
  });
  const deletes = currentFiles.filter((file) => !nextNames.has(file.name)).map((file) => file.name);

  const keptMetadata = filter(
    current.metadataText,
    (text) =>
      writes.length === 0 &&
      deletes.length === 0 &&
      getOrElse(
        map(parseExistingMetadata(text), (existing) => hasSameContent(existing, next.metadata)),
        () => false,
      ),
  );

  return {
    metadata: isSome(keptMetadata)
      ? { text: keptMetadata.value, isChanged: false }
      : { text: snapshotFileText(buildMetadata(next.metadata, stamp)), isChanged: true },
    writes,
    deletes,
  };
};

// Git with `core.autocrlf` checks files out with `\r\n`. The content is the same, so rewriting
// such a file would only touch its modified time on every run.
const isSameText = (currentText: string, nextText: string): boolean =>
  currentText.replaceAll("\r\n", "\n") === nextText;
