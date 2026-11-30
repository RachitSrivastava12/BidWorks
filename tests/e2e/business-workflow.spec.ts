import { expect, test } from "@playwright/test";
import { dialog, login, toast } from "./helpers";

const SOL = `E2E-ITB-${Date.now().toString().slice(-6)}`;
const TITLE = `E2E Parking Lot Resurfacing ${SOL}`;

test.describe.configure({ mode: "serial" });

test("1. login and executive dashboard", async ({ page }) => {
  await login(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Welcome back, Alex");
  await expect(page.getByText("Active opportunities").first()).toBeVisible();
  await expect(page.getByText("Upcoming deadlines")).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Analytics" }).click();
  await expect(page.getByRole("heading", { name: "Analytics" })).toBeVisible();
  await expect(page.getByText("Bid pipeline funnel")).toBeVisible();
});

test("2–10. import → pipeline → estimate → documents → award → project → change order → closeout", async ({
  page,
}) => {
  await login(page);
  let bidUrl = "";
  let projectUrl = "";

  await test.step("2. import an opportunity from a portal CSV export", async () => {
    await page.goto("/app/settings/data?entity=OPPORTUNITIES");
    const csv = `Solicitation #,Title,Agency,Due Date,State,NAICS,Description\n${SOL},${TITLE},Example County Public Works,12/31/2099,FL,237310,Mill and overlay parking lot with ADA restriping\n${SOL}-BAD,,Example County,not-a-date,FL,237310,missing title\n`;
    await page
      .getByLabel(/CSV file/)
      .setInputFiles({ name: "bidnet-export.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await page.getByRole("button", { name: "Upload & preview" }).click();
    await page.waitForURL(/\/app\/settings\/data\/.+/);
    await expect(page.getByText("Preview — nothing written yet")).toBeVisible();
    await expect(page.getByText("title is required")).toBeVisible();
    await page.getByLabel(/invalid row\(s\) will NOT be imported/).check();
    await page.getByRole("button", { name: "Commit import" }).click();
    await expect(page.getByText(/Committed .* · 1 written/)).toBeVisible();
    await page.goto(`/app/opportunities?q=${encodeURIComponent(SOL)}&deadline=any`);
    await expect(page.getByRole("link", { name: TITLE })).toBeVisible();
  });

  await test.step("3. add the opportunity to the bid pipeline", async () => {
    await page
      .getByRole("button", { name: /Pipeline/ })
      .first()
      .click();
    await page.waitForURL(/\/app\/bids\/.+/);
    bidUrl = page.url();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(TITLE);
    await expect(page.getByText("Discovered").first()).toBeVisible();
  });

  await test.step("4. create, price and approve an estimate", async () => {
    await page.getByRole("button", { name: "Estimate", exact: true }).click();
    await dialog(page).getByRole("button", { name: "Create" }).click();
    await page.waitForURL(/\/app\/estimates\/.+/);
    await page.getByRole("button", { name: "Add line" }).click();
    await page.getByLabel("Description, line 1").fill("Mill 2 in. and overlay SP-12.5");
    await page.getByLabel("Quantity, line 1").fill("4000");
    await page.getByLabel("Unit cost, line 1").fill("18.50");
    await page.getByRole("button", { name: "Add line" }).click();
    await page.getByLabel("Category, line 2").selectOption("SUBCONTRACTOR");
    await page.getByLabel("Description, line 2").fill("Thermoplastic restriping");
    await page.getByLabel("Unit cost, line 2").fill("6500");
    await page.getByRole("button", { name: "Save estimate" }).click();
    await toast(page, "Estimate saved");
    await expect(page.getByText("$80,500.00").first()).toBeVisible(); // 4000 × 18.50 + 6500 direct cost
    await page.getByRole("button", { name: "Submit for approval" }).click();
    await toast(page, "Submitted for approval");
    await page.getByRole("button", { name: "Approve" }).click();
    await toast(page, "Estimate approved");
    await expect(page.getByText("Approved").first()).toBeVisible();
  });

  await test.step("5. generate a bid document", async () => {
    await page.goto(bidUrl);
    await page.getByRole("button", { name: "Cover sheet" }).click();
    await toast(page, "Cover sheet generated and saved to Documents");
    await expect(page.getByText(/Bid Cover Sheet —/)).toBeVisible();
  });

  await test.step("6. move through review, complete the checklist, submit and award", async () => {
    const move = async (stage: string, extra?: () => Promise<void>) => {
      await page.getByRole("button", { name: "Move bid to another stage" }).click();
      await dialog(page).getByLabel("New stage").selectOption({ label: stage });
      if (extra) await extra();
      await dialog(page)
        .getByRole("button", { name: `Move to ${stage}` })
        .click();
      await toast(page, "Stage updated");
      await expect(dialog(page)).toBeHidden();
    };
    await move("Under review");
    await move("Qualified");
    await move("Estimating");
    await move("Ready to submit");
    // Submission is blocked until the required checklist is complete
    await page.getByRole("button", { name: "Move bid to another stage" }).click();
    await dialog(page).getByRole("button", { name: "Move to Submitted" }).click();
    await expect(dialog(page).getByRole("alert")).toContainText(/required submission checklist/);
    await page.keyboard.press("Escape");
    const open = page.getByRole("button", { name: "Mark complete" });
    await expect(open.first()).toBeVisible();
    for (let n = await open.count(); n > 0; n--) {
      await open.first().click();
      await expect(open).toHaveCount(n - 1);
    }
    await move("Submitted");
    await move("Awarded", async () => {
      await dialog(page).getByLabel("Award amount (USD)").fill("96500.00");
    });
    await expect(page.getByText("Awarded").first()).toBeVisible();
  });

  await test.step("7. convert the awarded bid into a project", async () => {
    await page.getByRole("button", { name: "Convert to project" }).click();
    await page.waitForURL(/\/app\/projects\/[^/?]+$/);
    projectUrl = page.url();
    await expect(page.getByText("Original contract")).toBeVisible();
    await expect(page.getByText("$96.5K").first()).toBeVisible();
  });

  await test.step("8. create and approve a change order", async () => {
    await page.goto(`${projectUrl}?tab=change-orders`);
    await page.getByRole("button", { name: "Change order" }).click();
    const d = dialog(page);
    await d.getByLabel("Title").fill("Additional ADA ramp");
    await d.getByLabel("Contract value impact").fill("3500");
    await d.getByLabel("Cost budget impact").fill("2800");
    await d.getByLabel("Schedule impact (days)").fill("3");
    await d.getByLabel("Scope description").fill("Owner-requested ADA ramp at the north entrance.");
    await d.getByRole("button", { name: "Create as draft" }).click();
    await toast(page, "Change order created");
    await page.getByRole("link", { name: "Additional ADA ramp" }).click();
    await page.getByRole("button", { name: "Submit for approval" }).click();
    await toast(page, "Submitted for approval");
    await page.getByRole("button", { name: "Approve" }).click();
    await dialog(page).getByRole("button", { name: "Approve and apply" }).click();
    await toast(page, "Change order approved and applied");
    await expect(page.getByText("Applied to contract")).toBeVisible();
  });

  await test.step("9. verify revised project financials", async () => {
    await page.goto(`${projectUrl}?tab=financials`);
    await expect(page.getByText("$100,000.00").first()).toBeVisible(); // 96,500 + 3,500
    await expect(page.getByText("$3,500.00").first()).toBeVisible();
    await expect(page.getByText("Approved change orders").first()).toBeVisible();
  });

  await test.step("10. run the project to closeout and complete it", async () => {
    await page.goto(projectUrl);
    for (const s of ["Pre Construction", "Active", "Substantial Completion", "Closeout"]) {
      await page.getByRole("button", { name: new RegExp(`^${s}`) }).click();
      await toast(page, `Status: ${s}`);
    }
    await page.goto(`${projectUrl}?tab=closeout`);
    const update = page.getByRole("button", { name: "Update", exact: true });
    await expect(update.first()).toBeVisible();
    for (let n = await update.count(); n > 0; n--) {
      await update.first().click();
      await dialog(page).getByLabel("Notes").fill("Verified complete (e2e)");
      await dialog(page).getByLabel("Complete").check();
      await dialog(page).getByRole("button", { name: "Save" }).click();
      await toast(page, "Closeout item updated");
      await expect(update).toHaveCount(n - 1);
    }
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: /^Completed/ }).click();
    await toast(page, "Status: Completed");
    await expect(page.getByText("Completed").first()).toBeVisible();
  });
});

test("11. subcontractor submits a quotation through the public portal", async ({ page }) => {
  await page.goto("/subcontractors");
  await expect(page.getByRole("heading", { name: "Open quotation requests" })).toBeVisible();
  await page.getByRole("link", { name: /Thermoplastic striping/ }).click();
  await page.getByLabel("Company name *").fill("E2E Striping LLC");
  await page.getByLabel("Contact name *").fill("Pat Tester");
  await page.getByLabel("Email *").fill("pat@e2e-striping.example");
  await page.getByLabel("Quotation amount (USD) *").fill("20,750.00");
  await page.getByLabel("Inclusions").fill("All markings and RPMs");
  await page.getByLabel(/Supporting documents/).setInputFiles({
    name: "quote.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n%%EOF"),
  });
  await page.waitForTimeout(3200); // form enforces a minimum completion time against bots
  await page.getByRole("button", { name: "Submit quotation" }).click();
  await expect(page.getByText("Quotation received.")).toBeVisible();
  await page.getByRole("link", { name: /\/subcontractors\/receipt\// }).click();
  await expect(page.getByText("$20,750.00")).toBeVisible();
  // Estimators see it in the side-by-side comparison
  await login(page, "estimator@summitridge.example");
  await page.goto("/app/subcontractors?tab=quotes");
  await page.getByRole("link", { name: /Thermoplastic striping/ }).click();
  await expect(page.getByRole("columnheader", { name: /E2E Striping LLC/ })).toBeVisible();
});

test("12. configure and test an automation", async ({ page }) => {
  await login(page);
  await page.goto("/app/automations");
  await page.getByRole("button", { name: "New automation" }).click();
  const d = dialog(page);
  await d.getByLabel("Name").fill("E2E award alert");
  await d.getByLabel("When this happens").selectOption({ label: "Bid awarded" });
  await d.getByRole("button", { name: "Add action" }).click();
  await d.getByLabel("Action 2 type").selectOption("task");
  await d.getByRole("button", { name: "Save automation" }).click();
  await page.waitForURL(/\/app\/automations\/.+/);
  await page.getByRole("button", { name: "Run test" }).click();
  await toast(page, "Test run complete");
  await expect(page.getByRole("cell", { name: /Succeeded/ }).first()).toBeVisible();
  await expect(page.getByText(/Dry run: would create task/)).toBeVisible();
});
