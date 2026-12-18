import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";

const runtime = "Import from @/lib/openui to keep the inspector off.";
const inspector =
  "The OpenUI inspector loads its code from cdn.jsdelivr.net. Daykeel keeps it off.";

export default [
  ...next,
  ...ts,
  {
    // src/lib/openui.ts turns off the OpenUI inspector before the runtime loads.
    ignores: ["src/lib/openui.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "@openuidev/react-lang", message: runtime },
            { name: "@openuidev/devtools", message: inspector },
          ],
        },
      ],
      // no-restricted-imports skips import(), for example a next/dynamic renderer.
      "no-restricted-syntax": [
        "error",
        {
          selector: "ImportExpression[source.value='@openuidev/react-lang']",
          message: runtime,
        },
        {
          selector: "ImportExpression[source.value='@openuidev/devtools']",
          message: inspector,
        },
      ],
    },
  },
];
