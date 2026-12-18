import { afterEach, expect, test, vi } from "vitest";
import { POST } from "../src/app/api/rates/route";
import { fetchRates, type RateRequest } from "../src/lib/rates-client";
import { dayNumber, isoDay } from "../src/lib/transactions";
import { referenceRates } from "../src/server/reference-rates";

const pair = { base: "EUR", quote: "USD", date: "2025-03-16" };
const signal = new AbortController().signal;
const host = "127.0.0.1:3089";
const origin = "http://" + host;
function post(body: unknown, extra: Record<string, string> = {}) {
  return POST(
    new Request(origin + "/api/rates", {
      method: "POST",
      headers: {
        host,
        origin,
        "x-what-if": "1",
        "Content-Type": "application/json",
        ...extra,
      },
      body: JSON.stringify(body),
    }),
  );
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("route accepts only local, bounded pair and date requests", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const body = { requests: [pair] };
  expect((await post(body, { origin: "https://example.org" })).status).toBe(
    403,
  );
  expect((await post(body, { "x-what-if": "" })).status).toBe(403);
  expect((await post(body, { "Content-Type": "text/plain" })).status).toBe(415);
  expect((await post({ padding: " ".repeat(8192) })).status).toBe(413);
  for (const bad of [
    { ...body, account: "private" },
    { requests: [{ ...pair, amount: 5 }] },
    { requests: [{ ...pair, base: "XYZ" }] },
    { requests: [{ ...pair, quote: "EUR" }] },
    { requests: [{ ...pair, date: "2025-02-29" }] },
    { requests: [] },
    { requests: Array(51).fill(pair) },
  ])
    expect((await post(bad)).status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});

test("historical range chooses only known observations on or before each date", async () => {
  const monday = { ...pair, date: "2025-03-17" };
  const fetch = vi.fn(async (url: URL) => {
    expect(url.href).toBe(
      "https://api.frankfurter.dev/v2/rates?base=EUR&quotes=USD&from=2025-03-09&to=2025-03-17",
    );
    return Response.json([
      { ...monday, rate: 1.086 },
      { ...pair, date: "2025-03-14", rate: 1.078123456 },
      { ...pair, quote: "CAD", rate: 1.6 },
    ]);
  });
  vi.stubGlobal("fetch", fetch);
  const body = { requests: [pair, pair, monday] };
  const expected = {
    quotes: [
      {
        ...pair,
        rate: "1.07812346",
        observed: "2025-03-14",
        source: "Frankfurter",
      },
      {
        ...monday,
        rate: "1.086",
        observed: monday.date,
        source: "Frankfurter",
      },
    ],
  };
  const result = await post(body);
  expect(result.headers.get("cache-control")).toBe("no-store");
  expect(await result.json()).toEqual(expected);
  expect(await (await post(body)).json()).toEqual(expected);
  expect(fetch).toHaveBeenCalledOnce();
});

test("today and future use latest, preserve requested dates and expire cached rates", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-08-30T09:00Z"));
  const today = { ...pair, base: "JPY", date: "2026-08-30" };
  const later = { ...today, date: "2028-07-01" };
  const fetch = vi.fn(async (url: URL) => {
    expect(url.href).toBe(
      "https://api.frankfurter.dev/v2/rates?base=JPY&quotes=USD",
    );
    return Response.json([
      { ...today, rate: 0.00642, date: "2026-08-28" },
      { ...today, rate: 1, date: "2026-08-31" },
    ]);
  });
  vi.stubGlobal("fetch", fetch);
  expect(await referenceRates([today, later], signal)).toEqual(
    [today, later].map((r) => ({
      ...r,
      source: "Frankfurter",
      rate: "0.00642",
      observed: "2026-08-28",
    })),
  );
  await referenceRates([later], signal);
  expect(fetch).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(16 * 60_000);
  await referenceRates([later], signal);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test("invalid, stale, unsupported and unavailable rates never create a settlement", async () => {
  const valid = { ...pair, base: "CAD" };
  vi.stubGlobal("fetch", async (url: URL) => {
    const base = url.searchParams.get("base")!;
    if (base === "CAD") return Response.json([{ ...valid, rate: 0.71 }]);
    if (base === "USN") return new Response(null, { status: 422 });
    if (base === "AUD") throw new Error("network offline");
    return Response.json([
      { ...pair, base, date: "2025-03-08", rate: 2 },
      { ...pair, base, rate: 0 },
      { ...pair, base, rate: -1 },
      { ...pair, base, rate: 1e-12 },
      { ...pair, base, rate: 1e10 },
      { ...pair, base, date: "2025-03-17", rate: 1.56 },
    ]);
  });
  const requests = ["AUD", "USN", "CAD", "INR"].map((base) => ({
    ...pair,
    base,
  }));
  expect(await (await post({ requests })).json()).toEqual({
    quotes: [
      { ...valid, rate: "0.71", observed: pair.date, source: "Frankfurter" },
    ],
  });
  expect((await post({ requests: [requests[0]] })).status).toBe(502);
  expect(await (await post({ requests: [requests[1]] })).json()).toEqual({
    quotes: [],
  });
});

test("an intraday quote never masks the previous day's final publication", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-08-20T23:59Z"));
  const transaction = { ...pair, base: "GBP", date: "2026-08-20" };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json([{ ...transaction, date: "2026-08-19", rate: 1.23 }]),
    )
    .mockResolvedValueOnce(Response.json([{ ...transaction, rate: 1.24 }]));
  vi.stubGlobal("fetch", fetch);
  expect((await referenceRates([transaction], signal))[0].observed).toBe(
    "2026-08-19",
  );
  vi.advanceTimersByTime(120_000);
  expect((await referenceRates([transaction], signal))[0].observed).toBe(
    transaction.date,
  );
  expect(fetch).toHaveBeenCalledTimes(2);
});

test("a batch limits provider concurrency and propagates cancellation to active requests", async () => {
  const controller = new AbortController();
  const requests = ["JPY", "GBP", "MXN", "NZD", "CHF", "NOK"].map((base) => ({
    ...pair,
    base,
    date: "2024-07-01",
  }));
  const signals: AbortSignal[] = [];
  vi.stubGlobal(
    "fetch",
    (_url: URL, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        signals.push(init.signal!);
        init.signal!.addEventListener("abort", () =>
          reject(init.signal!.reason),
        );
      }),
  );
  const pending = referenceRates(requests, controller.signal);
  expect(signals).toHaveLength(4);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(signals).toHaveLength(4);
  expect(signals.every((s) => s.aborted)).toBe(true);
});

test("client batches a full ledger and transmits only deduplicated currency pairs and dates", async () => {
  const rows = Array.from({ length: 500 }, (_, i) => ({
    ...pair,
    date: isoDay(dayNumber("2020-01-01") + i),
    label: "private",
    amount: 500n,
  }));
  const fetch = vi.fn(async (path: string, init: RequestInit) => {
    expect(path).toBe("/api/rates");
    expect(new Headers(init.headers).get("x-what-if")).toBe("1");
    const { requests } = JSON.parse(String(init.body)) as {
      requests: RateRequest[];
    };
    expect(requests).toHaveLength(50);
    expect(String(init.body)).not.toContain("private");
    return Response.json({
      quotes: requests.map((r) => ({
        ...r,
        observed: r.date,
        source: "Frankfurter",
        rate: "1.29",
      })),
    });
  });
  vi.stubGlobal("fetch", fetch);
  expect(await fetchRates([...rows, rows[0]], signal)).toHaveLength(500);
  expect(fetch).toHaveBeenCalledTimes(10);
});

test("client rejects out-of-scope rates and propagates caller cancellation", async () => {
  const controller = new AbortController();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        quotes: [
          {
            ...pair,
            observed: "2025-03-17",
            source: "Frankfurter",
            rate: "1.1",
          },
        ],
      }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 502 }))
    .mockImplementationOnce(() => {
      controller.abort();
      return Response.json({ quotes: [] });
    });
  vi.stubGlobal("fetch", fetch);
  await expect(fetchRates([pair], signal)).rejects.toThrow(/exchange rates/);
  await expect(fetchRates([pair], signal)).rejects.toThrow(/exchange rates/);
  await expect(fetchRates([pair], controller.signal)).rejects.toMatchObject({
    name: "AbortError",
  });
});
