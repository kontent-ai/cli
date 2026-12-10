import kontentAiConfig from "@kontent-ai/eslint-config";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  globalIgnores([
    "dist",
    "node_modules",
    "coverage",
    // A temporary copy of data-ops' snapshot code, kept as data-ops wrote it; see its README.
    "src/core/dataOpsSnapshot",
  ]),
  {
    extends: [kontentAiConfig],
    files: ["src/**/*.ts", "test/**/*.ts", "evals/**/*.ts", "scripts/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: ["./tsconfig.json"],
      },
    },
  },
  {
    files: ["src/core/**/*.ts"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        { patterns: [{ group: ["**/cli/**"], message: "core never imports from cli." }] },
      ],
    },
  },
  {
    files: ["src/cli/adapters/**/*.ts"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["**/commands/**"], message: "adapters never import from commands." },
          ],
        },
      ],
    },
  },
]);
