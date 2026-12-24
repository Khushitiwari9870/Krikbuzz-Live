import { expect, test } from "@playwright/test";

const stamp = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

test.describe("match centre", () => {
  test("loads the live scoreboard and updates without a page refresh", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20000 });
    const score = page.locator("section[aria-label='Live scoreboard']");
    await expect(score).toBeVisible({ timeout: 20000 });

    const initialText = await score.innerText();
    expect(initialText).toMatch(/\d+\/\d+/);

    await page.waitForTimeout(9000);
    const laterText = await score.innerText();
    const initialScore = initialText.match(/(\d+)\/(\d+)/)?.[1];
    const laterScore = laterText.match(/(\d+)\/(\d+)/)?.[1];
    expect(laterScore).toBeTruthy();
    expect(Number(laterScore)).toBeGreaterThanOrEqual(Number(initialScore));
  });

  test("shows the ball-by-ball feed with commentary", async ({ page }) => {
    await page.goto("/");
    const feed = page.locator("section[aria-label='Ball by ball feed']");
    await expect(feed).toBeVisible({ timeout: 20000 });
    await expect(feed.getByText(/^Over \d+/).first()).toBeVisible();
    const ballRows = feed.locator("article");
    const count = await ballRows.count();
    expect(count).toBeGreaterThan(0);
  });
});

test.describe("authentication", () => {
  test("signs up a new fan and logs out", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("Name").fill(`Fan ${stamp()}`);
    await page.getByLabel("Email").fill(`e2e-${stamp()}@krikbuzz.test`);
    await page.getByLabel("Password").fill("StrongPass123");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("button", { name: /log out/i })).toBeVisible({ timeout: 20000 });
    await page.getByRole("button", { name: /log out/i }).first().click();
    await expect(page.getByRole("link", { name: "Log in", exact: true })).toBeVisible({ timeout: 10000 });
  });

  test("logs in with valid credentials", async ({ page }) => {
    const email = `e2e-${stamp()}@krikbuzz.test`;
    await page.goto("/signup");
    await page.getByLabel("Name").fill("Login Fan");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("StrongPass123");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("button", { name: /log out/i }).first()).toBeVisible({ timeout: 20000 });
    await page.getByRole("button", { name: /log out/i }).first().click();

    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("StrongPass123");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByRole("button", { name: /log out/i }).first()).toBeVisible({ timeout: 20000 });
  });

  test("rejects a wrong password with a visible error", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(`e2e-${stamp()}@krikbuzz.test`);
    await page.getByLabel("Password").fill("DefinitelyWrong1");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByText(/invalid email or password/i)).toBeVisible({ timeout: 20000 });
  });
});
