// ﹏𓊝﹏ Lint rules for Air Strings. npm run lint
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";

export default tseslint.config(
  { ignores: ["dist/", "node_modules/", "public/", "tests/"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.ts"],
    languageOptions: { globals: globals.browser },
    rules: {
      // Empty catch blocks are deliberate here: storage, MIDI and audio calls can throw in
      // private windows or old browsers, and the app carries on without them.
      "no-empty": ["error", { allowEmptyCatch: true }],
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", caughtErrors: "none" }],
      "@typescript-eslint/no-non-null-assertion": "off",
      "no-shadow": "off",
      "@typescript-eslint/no-shadow": "warn",
      "prefer-const": ["error", { destructuring: "all" }],
      // `i ? g.lineTo(x, y) : g.moveTo(x, y)` is how the drawing code starts a path
      "@typescript-eslint/no-unused-expressions": ["error", { allowTernary: true, allowShortCircuit: true }],
    },
  },
  {
    files: ["src/workers/**/*.ts"],
    languageOptions: { globals: { ...globals.worker, ...globals.serviceworker } },
  },
  {
    files: ["scripts/**/*.mjs", "eslint.config.js"],
    languageOptions: { globals: globals.node },
  },
);
