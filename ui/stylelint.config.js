/** Warning-mode guardrail. It reports raw colors, radii, and shadows. It does not fail CI. */
export default {
  ignoreFiles: ["src/styles/tokens.css", "src/tenants/**/*.css"],
  rules: {
    "color-no-hex": [true, { severity: "warning" }],
    "declaration-property-value-disallowed-list": [
      {
        "/^border(?:-[a-z-]+)?-radius$/": ["/.+px/", "/.+rem/"],
        "box-shadow": ["/\\d/"],
      },
      { severity: "warning" },
    ],
  },
};
