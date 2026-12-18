import { expect, test } from "@playwright/test";
import type { Desktop, HostStatus, HostWrite } from "../src/lib/companion";

test("desktop asks permission and persists only valid, non-conflicting phone writes", async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    const status = new Set<(view: HostStatus) => void>(),
      writes = new Set<(write: HostWrite) => void>();
    let latest: HostStatus = { state: "off" },
      book = "";
    function set(next: HostStatus) {
      latest = next;
      status.forEach((callback) => callback(next));
      return next;
    }
    const host: Desktop = {
      interfaces: async () => ["192.168.2.4", "10.0.0.8"],
      status: async () => latest,
      start: async (ip) =>
        set({
          state: "inviting",
          link:
            "whatif://pair#host=" +
            ip +
            ":51500&pin=" +
            "a".repeat(64) +
            "&token=" +
            "b".repeat(64),
          expires: Date.now() + 180000,
        }),
      stop: async () => {
        set({ state: "off" });
      },
      approve: async (allow) => {
        set({ state: allow ? "connected" : "off" });
      },
      publish: ({ store }) => {
        book = store;
      },
      resolveWrite: (id, accepted) => {
        document.documentElement.dataset.ack = id + "-" + accepted;
      },
      onStatus: (cb) => {
        status.add(cb);
        return () => status.delete(cb);
      },
      onWrite: (cb) => {
        writes.add(cb);
        return () => writes.delete(cb);
      },
    };
    window.whatIfDesktop = host;
    document.addEventListener("request-pair", () =>
      set({ state: "pending", code: "945231" }),
    );
    document.addEventListener("phone-write", (event) => {
      const id = (event as CustomEvent<string>).detail;
      const store =
        id === "invalid"
          ? "{}"
          : JSON.stringify({ ...JSON.parse(book), current: "Household" });
      writes.forEach((cb) =>
        cb({ id, store, before: id === "stale" ? "" : book }),
      );
    });
  });
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto("/");
  await click("Settings");
  await click("Devices");
  await click("Connect phone");
  await expect(page.getByText("Waiting for phone")).toBeVisible();
  await page.screenshot({ path: info.outputPath("desktop-scan.png") });
  await page.evaluate(() => document.dispatchEvent(new Event("request-pair")));
  await expect(page.getByText("945 231")).toBeVisible();
  await expect(
    page.getByText(/read and edit every desktop workspace/),
  ).toBeVisible();
  await page.screenshot({ path: info.outputPath("desktop-approval.png") });
  await click("Allow");
  await expect(page.getByText("Phone connected")).toBeVisible();
  for (const id of ["invalid", "stale", "current"]) {
    await page.evaluate(
      (id) =>
        document.dispatchEvent(new CustomEvent("phone-write", { detail: id })),
      id,
    );
    await expect(page.locator("html")).toHaveAttribute(
      "data-ack",
      id + "-" + (id === "current"),
    );
    expect(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem("what-if.demo.v1")!).current,
      ),
    ).toBe(id === "current" ? "Household" : "Studio");
  }
  await click("Stop sharing");
  await expect(
    page.getByRole("button", { name: "Connect phone" }),
  ).toBeVisible();
  await click("Close settings");
  await expect(
    page.getByRole("button", { name: "Manage phone connection" }),
  ).toHaveCount(0);
});
