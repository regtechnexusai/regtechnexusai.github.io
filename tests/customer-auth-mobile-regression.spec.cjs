const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const base = process.env.TEST_BASE_URL || "http://127.0.0.1:4173";
let browser;
test.before(async () => { browser = await chromium.launch({ headless: true }); });
test.after(async () => { if (browser) await browser.close(); });

test("mobile signed-in header: non-button taps do not log out; explicit Sign out does", async () => {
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

  const statusBox = await status.boundingBox();
  assert.ok(statusBox, "signed-in status must have a rendered hit area");
  await page.mouse.click(statusBox.x + statusBox.width / 2, statusBox.y + statusBox.height / 2);
  assert.equal(logoutCalls, 0, "tapping signed-in status must not log out");
  const rootBox = await root.boundingBox();
  assert.ok(rootBox, "auth control must be rendered");
  await page.mouse.click(rootBox.x + rootBox.width - 2, rootBox.y + rootBox.height / 2);
  assert.equal(logoutCalls, 0, "tapping the control's non-button edge must not log out");

  await signOut.click();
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
