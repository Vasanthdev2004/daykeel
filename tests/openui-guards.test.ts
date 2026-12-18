import { readFileSync } from "node:fs";
import { ESLint } from "eslint";
import { expect, test } from "vitest";

const json = (file: string) => JSON.parse(readFileSync(file, "utf8"));

test("npm skips every OpenUI install script, including lang-core's install telemetry", () => {
  const { allowScripts } = json("package.json");
  const { packages } = json("package-lock.json") as {
    packages: Record<string, { hasInstallScript?: boolean }>;
  };
  const scripted = Object.entries(packages)
    .filter(
      ([path, entry]) =>
        entry.hasInstallScript && path.includes("node_modules/@openuidev/"),
    )
    .map(([path]) => path.slice(path.lastIndexOf("@openuidev/")));
  expect(scripted).toContain("@openuidev/lang-core");
  for (const name of scripted) expect(allowScripts?.[name]).toBe(false);
});

test(
  "the OpenUI runtime loads only through src/lib/openui.ts and the inspector never loads",
  {
    timeout: 60_000,
  },
  async () => {
    const eslint = new ESLint();
    const rules = async (code: string, filePath: string) => {
      const [result] = await eslint.lintText(code, { filePath });
      return result.messages.map((message) => message.ruleId);
    };
    const restricted = [
      'import { Renderer } from "@openuidev/react-lang";\nexport { Renderer };',
      'export { Renderer } from "@openuidev/react-lang";',
      'export const load = () => import("@openuidev/react-lang");',
      'import { OpenUIDevtools } from "@openuidev/devtools";\nexport { OpenUIDevtools };',
      'export const load = () => import("@openuidev/devtools");',
    ];
    for (const filePath of [
      "src/components/probe.tsx",
      "tests/probe.test.ts",
    ]) {
      for (const code of restricted) {
        expect(await rules(code, filePath), code).toEqual([
          expect.stringMatching(/^no-restricted-(?:imports|syntax)$/),
        ]);
      }
      expect(
        await rules(
          'import { Renderer } from "@/lib/openui";\nexport { Renderer };',
          filePath,
        ),
      ).toEqual([]);
    }
    const openui = "src/lib/openui.ts";
    expect(await rules(readFileSync(openui, "utf8"), openui)).toEqual([]);
  },
);
