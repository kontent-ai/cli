// Trimmed copy of data-ops' src/utils/typeguards.ts: only the guard the snapshot code uses.
export const notNullOrUndefined = <T>(arg: T | undefined | null): arg is T =>
  arg !== undefined && arg !== null;
