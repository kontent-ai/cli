import type { JsonObject } from "@kontent-ai/core-sdk";
import { describe, expect, it } from "vitest";
import { contentModelFileText } from "../../src/core/contentModel/fileText.js";

describe("contentModelFileText", () => {
  it("indents by two spaces, uses \\n and ends with a newline", () => {
    const text = contentModelFileText({
      id: "a1",
      codename: "article",
      elements: [{ type: "text" }],
      content_groups: [],
      is_active: true,
    });

    expect(text).toBe(
      [
        "{",
        '  "id": "a1",',
        '  "codename": "article",',
        '  "elements": [',
        "    {",
        '      "type": "text"',
        "    }",
        "  ],",
        '  "content_groups": [],',
        '  "is_active": true',
        "}",
        "",
      ].join("\n"),
    );
  });

  it("keeps keys in the order the API sent them", () => {
    const entity = JSON.parse('{"name":"Article","id":"a1","codename":"article"}') as JsonObject;

    expect(contentModelFileText(entity)).toBe(
      ["{", '  "name": "Article",', '  "id": "a1",', '  "codename": "article"', "}", ""].join("\n"),
    );
  });

  it("writes non-ASCII characters as they are", () => {
    expect(contentModelFileText({ codename: "French_–_Switzerland" })).toContain(
      '"French_–_Switzerland"',
    );
  });

  it("gives the same text for the same response on every run", () => {
    const response = '{"id":"a1","elements":[{"id":"e1","type":"text","name":"Title"}]}';

    expect(contentModelFileText(JSON.parse(response) as JsonObject)).toBe(
      contentModelFileText(JSON.parse(response) as JsonObject),
    );
  });
});
