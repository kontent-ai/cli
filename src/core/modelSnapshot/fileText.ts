/**
 * The text of a snapshot file, serialized as data-ops serializes it: two-space indent and no final
 * newline, so a file matches what `data-ops sync snapshot` writes from the same model byte for
 * byte. Keys keep the order the Management API sent them in.
 */
export const snapshotFileText = (value: unknown): string => JSON.stringify(value, null, 2);
