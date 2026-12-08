import { z } from "zod/mini";
import { none, type Option, some } from "../lib/option.js";
import { fromThrowable, isErr } from "../lib/result.js";

export const manifestFileName = "manifest.json";

/** `manifest.json`. Nothing in it changes between runs, so an unchanged environment gives no diff. */
export type ContentModelManifest = Readonly<{
  format_version: string;
  environment_id: string;
  management_api_version: string;
  kinds: ReadonlyArray<string>;
}>;

const formatVersion = "1.0";

/** `kinds` lists only the kinds that were pulled, so readers can tell a left-out kind from an empty one. */
export const buildContentModelManifest = (
  environmentId: string,
  kinds: ReadonlyArray<string>,
): ContentModelManifest => ({
  format_version: formatVersion,
  environment_id: environmentId,
  management_api_version: "v2",
  kinds,
});

/** The fields of an existing `manifest.json` that make it a content model manifest. */
export type ExistingManifest = Pick<
  ContentModelManifest,
  "format_version" | "environment_id" | "kinds"
>;

const existingManifestSchema = z.object({
  format_version: z.string(),
  environment_id: z.string(),
  kinds: z.array(z.string()),
});

/** None when the text isn't a content model manifest, such as a web app's `manifest.json`. */
export const parseContentModelManifest = (text: string): Option<ExistingManifest> => {
  const json = fromThrowable(
    (): unknown => JSON.parse(text),
    () => undefined,
  );
  if (isErr(json)) {
    return none;
  }
  const parsed = existingManifestSchema.safeParse(json.value);
  return parsed.success ? some(parsed.data) : none;
};
