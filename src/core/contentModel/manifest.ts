import { z } from "zod/mini";
import { fromThrowable, isOk } from "../lib/result.js";
import { contentModelKinds } from "./kinds.js";

export const manifestFileName = "manifest.json";

/** `manifest.json`. Nothing in it changes between runs, so an unchanged environment gives no diff. */
export type ContentModelManifest = Readonly<{
  format_version: string;
  environment_id: string;
  management_api_version: string;
  kinds: ReadonlyArray<string>;
}>;

const formatVersion = "1.0";

export const buildContentModelManifest = (environmentId: string): ContentModelManifest => ({
  format_version: formatVersion,
  environment_id: environmentId,
  management_api_version: "v2",
  kinds: contentModelKinds.map((kind) => kind.name),
});

const contentModelManifestSchema = z.object({
  format_version: z.string(),
  environment_id: z.string(),
  kinds: z.array(z.string()),
});

export const isContentModelManifest = (text: string): boolean => {
  const json = fromThrowable(
    (): unknown => JSON.parse(text),
    () => undefined,
  );
  return isOk(json) && contentModelManifestSchema.safeParse(json.value).success;
};
