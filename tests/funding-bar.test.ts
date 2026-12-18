import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { FundingBar } from "../src/visuals/charts/FundingBar";

const large = 10n ** 24n;

test.each([
  [-30000n, 80000n, 0],
  [69000n, 80000n, 86.25],
  [79999n, 80000n, 99.99],
  [80000n, 80000n, 100],
  [81000n, 80000n, 100],
  [large - 1n, large, 99.99],
  [0n, 0n, 100],
  [-1n, 0n, 0],
] as const)(
  "funding %s toward %s displays %s percent",
  (funded, required, expected) => {
    const html = renderToStaticMarkup(
      createElement(FundingBar, {
        funded,
        required,
        label: "Reserve coverage",
      }),
    );
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-label="Reserve coverage"');
    expect(html).toContain('aria-valuenow="' + expected + '"');
    expect(html).toContain("width:" + expected + "%");
    expect(html).toContain(expected === 100 ? "bg-(--mint)" : "bg-info");
  },
);
