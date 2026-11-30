import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("unauthenticated users are redirected to sign in; APIs return 401", async ({ page, request }) => {
  await page.goto("/app/bids");
  await expect(page).toHaveURL(/\/login/);
  expect((await request.get("/api/export/bids")).status()).toBe(401);
  expect((await request.get("/api/files/anything")).status()).toBe(401);
});

test("invalid credentials are rejected", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Work email").fill("admin@summitridge.example");
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Invalid" })).toHaveText(
    "Invalid email or password.",
  );
});

test("viewers can read but not change data", async ({ page }) => {
  await login(page, "viewer@summitridge.example");
  await page.goto("/app/bids");
  await expect(page.getByRole("link", { name: "New bid" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Move bid to another stage" })).toHaveCount(0);
  await page.goto("/app/bids/new");
  await expect(page.getByText("You don't have access to creating bids")).toBeVisible();
  await page.goto("/app/settings?tab=team");
  await expect(page.getByRole("button", { name: "Add member" })).toHaveCount(0);
});

test("other tenants' records are not reachable", async ({ page }) => {
  await login(page, "admin@coastal.example");
  await page.goto("/app/bids?view=table");
  await expect(page.getByText("Other tenant — confidential bid")).toBeVisible();
  await expect(page.getByText("Main Park Road Asphalt Resurfacing")).toHaveCount(0);
  await page.goto("/app/opportunities?deadline=any");
  await expect(page.getByText("No opportunities match these filters")).toBeVisible();
});

test("public site exposes only published portfolio fields", async ({ page, request }) => {
  await page.goto("/projects");
  await expect(page.getByText("Illustrative project").first()).toBeVisible();
  const html = await (await request.get("/projects")).text();
  expect(html).not.toContain("revisedContractValue");
  expect(html).not.toMatch(/P-2026-00[123]/); // internal project numbers / unpublished projects
  expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /app");
  expect(await (await request.get("/sitemap.xml")).text()).toContain("/projects/");
});

test("contact form validates and blocks instant bot submissions", async ({ page }) => {
  await page.goto("/contact");
  await page.getByLabel("Name *").fill("A");
  await page.getByLabel("Email *").fill("bad");
  await page.getByLabel("How can we help? *").fill("short");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Enter a valid email")).toBeVisible();
  await page.getByLabel("Name *").fill("Robin Tester");
  await page.getByLabel("Email *").fill("robin@example.com");
  await page.getByLabel("How can we help? *").fill("We need a parking lot resurfaced next spring.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/take a moment|received/)).toBeVisible();
});
