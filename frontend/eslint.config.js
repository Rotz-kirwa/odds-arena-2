const react = require("eslint-plugin-react");
const hooks = require("eslint-plugin-react-hooks");
const globals = require("globals");
module.exports = [{
  files: ["src/**/*.{js,jsx}"],
  languageOptions: {
    ecmaVersion: "latest", sourceType: "module",
    parserOptions: { ecmaFeatures: { jsx: true } },
    globals: { ...globals.browser, ...globals.jest, process: "readonly" },
  },
  plugins: { react, "react-hooks": hooks },
  rules: { "no-undef": "error", "react/jsx-no-undef": "error", "react-hooks/rules-of-hooks": "error",
           "react-hooks/exhaustive-deps": "warn", "react/jsx-uses-vars": "error" },
}];
