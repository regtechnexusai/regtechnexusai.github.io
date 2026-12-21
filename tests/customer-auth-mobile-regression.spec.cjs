const { test, expect } = require("@playwright/test");
const path = require("node:path");
const { spawn } = require("node:child_process");

const base = process.env.TEST_BASE_URL || "http://127.0.0.1:4173";

test.describe("customer auth mobile header", () => {
  test("signed-in state exposes sign-out; tapping status/header whitespace does not log out", async ({ page }) => {
    let logoutCalls = 0;
    await page.route("https://auth-staging.regtechnexusai.com/api/me", route =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
        authenticated: true, customer: { email: "qa.customer@example.com" }
      }) })
    );
    await page.route("https://auth-staging.regtechnexusai.com/api/csrf", route =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ csrf_token: "test-csrf" }) })
    );
    await page.route("https://auth-staging.regtechnexusai.com/auth/logout", route => {
      logoutCalls += 1;
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base, { waitUntil: "domcontentloaded" });
    const root = page.locator("#customer-auth-control");
    await expect(root.locator(".customer-auth-status")).toContainText("Signed in");
    const signOut = root.locator("button[data-auth-logout]");
    await expect(signOut).toBeVisible();

    await root.locator(".customer-auth-status").tap();
    await page.locator("header").first().tap({ position: { x: 5, y: 5 } }).catch(() => {});
    expect(logoutCalls).toBe(0);
    await expect(signOut).toBeVisible();

    await signOut.tap();
    await expect.poll(() => logoutCalls).toBe(1);
    await expect(root.locator("[data-auth-login]")).toBeVisible();
  });

  test("signed-out state shows customer sign-in on mobile", async ({ page }) => {
    await page.route("https://auth-staging.regtechnexusai.com/api/me", route =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: false }) })
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#customer-auth-control [data-auth-login]")).toBeVisible();
  });
});
