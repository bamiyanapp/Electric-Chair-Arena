import eslint from "@eslint/js";
import tseslint from "typescript-eslint";
import sonarjs from "eslint-plugin-sonarjs";

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  sonarjs.configs.recommended,
  {
    ignores: [".next/**", "dist/**", "out/**", "node_modules/**", "postcss.config.js"],
  },
  {
    rules: {
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": "error",
      complexity: ["error", 15],
      // dev-standardsの必須ルール（issue #589）。既に超えるファイルは
      // 下のラチェット値で固定し、分割（issue #527）に合わせて下げる。
      "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: ["src/app/page.tsx"],
    rules: { "max-lines": ["error", { max: 1950, skipBlankLines: true, skipComments: true }] },
  },
  {
    files: ["src/app/page.test.tsx"],
    rules: { "max-lines": ["error", { max: 1600, skipBlankLines: true, skipComments: true }] },
  },
);
