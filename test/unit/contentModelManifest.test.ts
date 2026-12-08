import { describe, expect, it } from "vitest";
import { contentModelFileText } from "../../src/core/contentModel/fileText.js";
import { contentModelKinds } from "../../src/core/contentModel/kinds.js";
import {
  buildContentModelManifest,
  parseContentModelManifest,
} from "../../src/core/contentModel/manifest.js";
import { none, some } from "../../src/core/lib/option.js";

const ENV_ID = "975bf280-fd91-488c-994c-2f04416e5ee3";
const ALL_KINDS = contentModelKinds.map(({ name }) => name);

describe("buildContentModelManifest", () => {
  it("writes the manifest from the spec", () => {
    expect(contentModelFileText(buildContentModelManifest(ENV_ID, ALL_KINDS))).toBe(
      [
        "{",
        '  "format_version": "1.0",',
        `  "environment_id": "${ENV_ID}",`,
        '  "management_api_version": "v2",',
        '  "kinds": [',
        '    "environment",',
        '    "types",',
        '    "snippets",',
        '    "taxonomies",',
        '    "languages",',
        '    "collections",',
        '    "workflows"',
        "  ]",
        "}",
        "",
      ].join("\n"),
    );
  });

  it("lists only the kinds it's given", () => {
    expect(buildContentModelManifest(ENV_ID, ["types", "snippets"]).kinds).toEqual([
      "types",
      "snippets",
    ]);
  });
});

describe("parseContentModelManifest", () => {
  it("reads back a manifest the CLI wrote", () => {
    const text = contentModelFileText(buildContentModelManifest(ENV_ID, ["types", "snippets"]));

    expect(parseContentModelManifest(text)).toEqual(
      some({ format_version: "1.0", environment_id: ENV_ID, kinds: ["types", "snippets"] }),
    );
  });

  it.each([
    { name: "a web app's manifest", text: JSON.stringify({ name: "My App", icons: [] }) },
    {
      name: "a manifest without kinds",
      text: JSON.stringify({ format_version: "1.0", environment_id: ENV_ID }),
    },
    { name: "text that isn't JSON", text: "{ not json" },
  ])("refuses $name", ({ text }) => {
    expect(parseContentModelManifest(text)).toEqual(none);
  });
});
