import { expect, type Page } from "@playwright/test";

export const PASSWORD = "BidWorksDemo!2026";

export async function login(page: Page, email = "admin@summitridge.example") {
  await page.goto("/login");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/app/);
}

/** Wait for a sonner toast containing text. */
export async function toast(page: Page, text: string | RegExp) {
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();
}

export function dialog(page: Page) {
  return page.getByRole("dialog");
}
