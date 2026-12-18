import js from "@eslint/js";
import globals from "globals";
import sonarjs from "eslint-plugin-sonarjs";

export default [
  js.configs.recommended,
  sonarjs.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        ...globals.node,
      },
    },
    rules: {
      "no-unused-vars": "error",
      complexity: ["error", 15],
      // dev-standardsの必須ルール（issue #589）。既に超えるファイルは
      // 下のラチェット値で固定し、分割（issue #528）に合わせて下げる。
      "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: ["handler.js"],
    rules: { "max-lines": ["error", { max: 400, skipBlankLines: true, skipComments: true }] },
  },
  {
    files: ["nash.js"],
    rules: { "max-lines": ["error", { max: 350, skipBlankLines: true, skipComments: true }] },
  },
  {
    files: ["handler.test.js"],
    rules: { "max-lines": ["error", { max: 1200, skipBlankLines: true, skipComments: true }] },
  },
  {
    files: ["nash.test.js"],
    rules: { "max-lines": ["error", { max: 650, skipBlankLines: true, skipComments: true }] },
  },
  {
    // AIプレイヤーの確率的な意思決定（椅子の選択・fictitious play等）と、
    // エラー応答の相関用requestId生成（http.js）でMath.random()を使用する。
    // セキュリティ非依存のためsonarjs/pseudo-random（S2245）は対象外とする
    files: ["handler.js", "nash.js", "http.js", "aiStrategy.js"],
    rules: {
      "sonarjs/pseudo-random": "off",
    },
  },
];
