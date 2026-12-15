// Error checks only: preserve cascade order, theme overrides and hand-written layout.
export default {
  rules: {
    "block-no-empty": true,
    "color-no-invalid-hex": true,
    "declaration-block-no-duplicate-properties": [true, { ignore: ["consecutive-duplicates-with-different-values"] }],
    "property-no-unknown": true,
    "selector-type-no-unknown": [true, { ignoreTypes: ["astro-dev-toolbar"] }],
    "string-no-newline": true,
  },
};
