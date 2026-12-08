/** Where a kind's entities sit in its Management API response. */
export type ResponseShape =
  | Readonly<{ kind: "wrapper"; key: string }>
  | Readonly<{ kind: "array" }>
  | Readonly<{ kind: "entity" }>;

/**
 * How a folder names its files: by codename, falling back to the id when the codename isn't a
 * safe file name, or always by id.
 */
export type FileNaming = "codename" | "id";

/** Where a kind's entities go in the content model folder. */
export type StoredIn =
  | Readonly<{ kind: "file"; name: string }>
  | Readonly<{ kind: "folder"; name: string; namedBy: FileNaming }>;

export type ContentModelKind = Readonly<{
  name: string;
  /** In `kontent mapi` form, resolved with `resolveMapiEndpoint`. */
  endpoint: string;
  response: ResponseShape;
  storedIn: StoredIn;
  /** Every folder holds a required kind. A best-effort kind the credential can't read is left out. */
  isRequired: boolean;
}>;

/** The kinds of format version 1, in the order the manifest lists them. */
export const contentModelKinds = [
  {
    name: "environment",
    endpoint: "projects/{environment_id}",
    response: { kind: "entity" },
    storedIn: { kind: "file", name: "environment.json" },
    isRequired: false,
  },
  {
    name: "types",
    endpoint: "types",
    response: { kind: "wrapper", key: "types" },
    storedIn: { kind: "folder", name: "types", namedBy: "codename" },
    isRequired: true,
  },
  {
    name: "snippets",
    endpoint: "snippets",
    response: { kind: "wrapper", key: "snippets" },
    storedIn: { kind: "folder", name: "snippets", namedBy: "codename" },
    isRequired: true,
  },
  {
    name: "taxonomies",
    endpoint: "taxonomies",
    response: { kind: "wrapper", key: "taxonomies" },
    storedIn: { kind: "folder", name: "taxonomies", namedBy: "codename" },
    isRequired: false,
  },
  {
    name: "languages",
    endpoint: "languages",
    response: { kind: "wrapper", key: "languages" },
    storedIn: { kind: "folder", name: "languages", namedBy: "id" },
    isRequired: false,
  },
  {
    name: "collections",
    endpoint: "collections",
    response: { kind: "wrapper", key: "collections" },
    storedIn: { kind: "folder", name: "collections", namedBy: "codename" },
    isRequired: false,
  },
  {
    name: "workflows",
    endpoint: "workflows",
    response: { kind: "array" },
    storedIn: { kind: "folder", name: "workflows", namedBy: "codename" },
    isRequired: false,
  },
] as const satisfies ReadonlyArray<ContentModelKind>;
