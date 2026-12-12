// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*"],
  },
  {
    rules: {
      // eslint-config-expo 58 turns these React Compiler rules on. Existing code breaks them in
      // many places; the compiler skips such components, as it did on SDK 55. Turning them on
      // means rewriting those components, which is separate from the SDK upgrade.
      "react-hooks/refs": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/globals": "off",
    },
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      // eslint-plugin-import cannot read enums that expo-notifications re-exports with
      // `export *` (AndroidImportance). TypeScript checks namespace members in these files.
      "import/namespace": "off",
    },
  },
]);
