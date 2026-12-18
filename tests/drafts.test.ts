import { expect, test } from "vitest";
import { personalDraft, sampleDraft } from "../src/lib/drafts";

// Spanish and French may use nonbreaking spaces around currency symbols.
const spaced = (value: string) => value.replace(/\s+/gu, " ");

test("the original English invoice and personal requests are unchanged", () => {
  expect(sampleDraft(300000n, 100000n, 200000n, 19, "en")).toBe(
    "Could we split the €3,000 invoice into €1,000 by March 11 and €2,000 on March 19? The total stays the same. Would those dates work for you?",
  );
  expect(
    personalDraft("KWD", 1001n, 1999n, "2028-02-29", "2028-03-05", "en"),
  ).toBe(
    "Could we split the KWD 3 payment into KWD 1.001 by Feb 29, 2028 and KWD 1.999 on Mar 5, 2028? The total stays the same. Would those dates work for you?",
  );
  expect(
    personalDraft("JPY", 12345n, 0n, "2027-12-31", "2028-01-05", "en"),
  ).toBe(
    "Could you send the ¥12,345 payment by Dec 31, 2027 instead of Jan 5, 2028?",
  );
});

test("localized invoices preserve both dates and the two parts to the cent", () => {
  const es = spaced(sampleDraft(300000n, 99999n, 200001n, 19, "es"));
  expect(es).toContain("la factura");
  expect(es).toContain("999,99 € a más tardar el 11 de marzo");
  expect(es).toMatch(/2\.?000,01 € el 19 de marzo/);
  const fr = spaced(sampleDraft(300000n, 99999n, 200001n, 19, "fr"));
  expect(fr).toContain("la facture de 3 000 €");
  expect(fr).toContain("999,99 € au plus tard le 11 mars");
  expect(fr).toContain("2 000,01 € le 19 mars");
  const ta = sampleDraft(300000n, 99999n, 200001n, 19, "ta");
  expect(ta).toContain("விலைப்பட்டியலில் உள்ள €3,000");
  expect(ta).toContain("11 மார்ச் தேதிக்குள் €999.99");
  expect(ta).toContain("19 மார்ச் அன்று மீதமுள்ள €2,000.01");
});

test("personal drafts use UTC dates and preserve integer, three and four-place native units", () => {
  const by = "2028-02-29",
    due = "2028-03-03";
  const es = spaced(personalDraft("JPY", 800n, 100n, by, due, "es"));
  expect(es).toContain("800 JPY a más tardar el 29 de febrero de 2028");
  expect(es).toContain("100 JPY el 3 de marzo de 2028");
  const fr = spaced(
    personalDraft("KWD", 999999999999999998n, 1n, by, due, "fr"),
  );
  expect(fr).toContain("999 999 999 999 999,999 KWD");
  expect(fr).toContain("999 999 999 999 999,998 KWD");
  expect(fr).toContain("0,001 KWD le 3 mars 2028");
  const ta = spaced(personalDraft("CLF", 1234560001n, 2n, by, due, "ta"));
  expect(ta).toContain("CLF 1,23,456.0003");
  expect(ta).toContain("29 பிப்ரவரி, 2028 தேதிக்குள் CLF 1,23,456.0001");
  expect(ta).toContain("CLF 0.0002");
});

test("the single-payment requests mention no zero remainder or private context", () => {
  for (const language of ["en", "es", "fr", "ta"] as const) {
    const text = personalDraft(
      "EUR",
      12345n,
      0n,
      "2027-12-31",
      "2028-01-05",
      language,
    );
    expect(text).toContain("2027");
    expect(text).toContain("2028");
    expect(text.match(/€/g)).toHaveLength(1);
    expect(text).toMatch(/123[.,]45/);
    expect(text).not.toMatch(
      /balance|reserve|rent|ledger|studio|saldo|alquiler|loyer|solde|வாடகை|இருப்பு/i,
    );
  }
});
