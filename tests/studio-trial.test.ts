import { expect, test } from "vitest";
import { validate } from "../src/lib/layout-language";
import { minimumAdvance, runTrial, startTrial } from "../src/lib/studio-trial";

test("the trial checks rent before a same-day receipt and keeps month-end cash unchanged", () => {
  const baseline = runTrial(startTrial);
  expect(baseline.result.final).toBe(300000n);
  for (let invoice = 5; invoice <= 19; invoice++) {
    const { result, rent, code } = runTrial({ view: "purchase", invoice });
    expect(validate(code)).toBe(code);
    expect(result.final).toBe(baseline.result.final);
    expect(rent.balance).toBe(invoice < 12 ? 300000n : -30000n);
  }
});

test("the same split and counteroffer solver works across dates and custom offers", () => {
  expect(minimumAdvance).toBe(100000n);
  for (const invoice of [12, 14, 19]) {
    const split = runTrial({ view: "split", invoice, early: minimumAdvance });
    expect(split.result.breach).toBeNull();
    expect(split.rent.balance).toBe(split.reserve);
    expect(validate(split.code)).toBe(split.code);
    for (const early of [0n, 100n, 87300n, 90000n, 99900n]) {
      const options = { view: "counter", invoice, early } as const;
      const safe = runTrial({ ...options, more: false });
      const over = runTrial({ ...options, more: true });
      expect(validate(safe.code)).toBe(safe.code);
      expect(safe.plan).toMatchObject({
        invoice,
        early,
        cap: early,
        purchase: 8,
      });
      expect(safe.result.breach).toBeNull();
      expect(over.plan.price).toBe(safe.plan.price + 1n);
      expect(over.result.breach?.id).toBe("rent");
      expect(runTrial({ ...options, more: false })).toEqual(safe);
    }
  }
});
