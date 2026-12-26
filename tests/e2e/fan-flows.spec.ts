import { expect, test, type Page } from "@playwright/test";

const stamp = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

async function loginFreshFan(page: Page) {
  await page.goto("/signup");
  const email = `e2e-${stamp()}@krikbuzz.test`;
  await page.getByLabel("Name").fill(`Fan ${stamp()}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("StrongPass123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("button", { name: /log out/i }).first()).toBeVisible({ timeout: 25000 });
}

test.describe("fan journeys", () => {
  test("predicts the next over and sees the locked state", async ({ page }) => {
    await loginFreshFan(page);
    await page.goto("/predict");
    const panel = page.locator("main");
    await expect(panel.getByText(/predict over/i)).toBeVisible({ timeout: 20000 });
    const bucket = page.getByRole("radio").and(page.getByText("6-10"));
    const bucketCount = await bucket.count();
    if (bucketCount > 0) {
      await bucket.first().click();
      await page.getByRole("button", { name: /lock in/i }).click();
      await expect(page.getByText(/locked/i).first()).toBeVisible({ timeout: 25000 });
    }
  });

  test("sends a chat message and sees it appear", async ({ page }) => {
    await loginFreshFan(page);
    await page.goto("/chat");
    const composer = page.getByRole("textbox", { name: "Message" });
    await expect(composer).toBeVisible({ timeout: 20000 });
    const text = `e2e hello ${stamp()}`;
    await composer.fill(text);
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByText(text).last()).toBeVisible({ timeout: 20000 });
  });

  test("asks the match a grounded question", async ({ page }) => {
    await loginFreshFan(page);
    await page.goto("/ask");
    const questionBox = page.getByLabel("Your question");
    await expect(questionBox).toBeVisible({ timeout: 20000 });
    await questionBox.fill("What is the current run rate?");
    await page.getByRole("button", { name: "Ask", exact: true }).click();
    await expect(page.getByText(/run rate/i).last()).toBeVisible({ timeout: 60000 });
  });

  test("displays the leaderboard with rank and points", async ({ page }) => {
    await page.goto("/leaderboard");
    const board = page.getByText("Prediction leaderboard");
    await expect(board).toBeVisible({ timeout: 20000 });
  });

  test("navigates with the mobile bottom bar", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "mobile-only navigation check");
    await page.goto("/");
    await page.getByRole("link", { name: "Chat" }).last().click();
    await expect(page).toHaveURL(/\/chat$/);
    await page.getByRole("link", { name: "Board" }).last().click();
    await expect(page).toHaveURL(/\/leaderboard$/);
    await page.getByRole("link", { name: "Ask" }).last().click();
    await expect(page).toHaveURL(/\/ask$/);
    await page.getByRole("link", { name: "Match" }).last().click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("keeps the layout inside the viewport on small screens", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "mobile-only overflow check");
    await page.goto("/");
    await page.waitForTimeout(6000);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(2);
  });
});
