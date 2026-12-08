/** The county guide draws its national map and copies the full spec from the same files. */
import { readFile } from "node:fs/promises";
import { expect } from "@playwright/test";
import { test } from "./test";

test("waits for the county files, draws the map and copies the complete spec", async ({
  context,
  page,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const release = Promise.withResolvers<void>();
  await page.route("**/demo-data/*.json", async (route) => {
    await release.promise;
    await route.continue();
  });
  await page.goto("/docs/maps/county-map/");
  const figure = page.locator('[data-demo="maps/counties-national"]');
  try {
    await figure.scrollIntoViewIfNeeded();
    await expect(
      figure.getByText("This chart is drawn in the browser.", { exact: false }),
    ).toBeVisible();
    await figure.getByRole("button", { name: "Copy", exact: true }).click();
    await expect(figure.getByRole("status")).toBeEmpty();
  } finally {
    release.resolve();
  }
  await expect(figure.getByRole("status")).toHaveText("Copied the Spec code.");
  const county = (fips: string) => figure.locator(`.demo-live path[data-feature-id="${fips}"]`);
  await expect(county("06037")).toBeVisible();
  await expect(county("15003")).toBeVisible();
  await expect(county("02020")).toBeVisible();
  const markdown = await readFile("dist/docs/maps/county-map.md", "utf8");
  const national = /## Counties across the US[\s\S]*?```json\n([\s\S]*?)\n```/.exec(markdown)?.[1];
  expect(JSON.parse(await page.evaluate(() => navigator.clipboard.readText()))).toEqual(
    JSON.parse(national ?? ""),
  );
});
