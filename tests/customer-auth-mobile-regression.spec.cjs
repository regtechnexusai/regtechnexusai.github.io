const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const base = process.env.TEST_BASE_URL || "http://127.0.0.1:4173";
let browser;
test.before(async () => { browser = await chromium.launch({ headless: true }); });
test.after(async () => { if (browser) await browser.close(); });

test("mobile signed-in header is visible and only the Sign out button logs out", async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  let logoutCalls = 0;
  await page.route("https://auth-staging.regtechnexusai.com/api/me", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({ authenticated: true, customer: { email: "qa.customer@example.com" } })
  }));
  await page.route("https://auth-staging.regtechnexusai.com/api/csrf", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ csrf_token: "test-csrf" })
  }));
  await page.route("https://auth-staging.regtechnexusai.com/auth/logout", route => {
    logoutCalls += 1;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
  });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  const root = page.locator("#customer-auth-control");
  const status = root.locator(".customer-auth-status");
  const signOut = root.locator("button[data-auth-logout]");
  await status.waitFor({ state: "visible" });
  await signOut.waitFor({ state: "visible" });
  await status.tap();
  assert.equal(logoutCalls, 0, "tapping the signed-in status must not log out");
  await signOut.tap();
  await page.waitForFunction(() => document.querySelector("#customer-auth-control [data-auth-login]") !== null);
  assert.equal(logoutCalls, 1, "only explicit Sign out should call logout");
  await context.close();
});

test("mobile signed-out header exposes Customer sign in", async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.route("https://auth-staging.regtechnexusai.com/api/me", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: false })
  }));
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.locator("#customer-auth-control [data-auth-login]").waitFor({ state: "visible" });
  await context.close();
});
