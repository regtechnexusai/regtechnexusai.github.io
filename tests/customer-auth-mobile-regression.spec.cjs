const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const base = process.env.TEST_BASE_URL || "http://127.0.0.1:4173";
const productBase = base.replace(/\/$/, "") + "/icms-2026/pro/";
let browser;
test.before(async () => { browser = await chromium.launch({ headless: true }); });
test.after(async () => { if (browser) await browser.close(); });

test("mobile signed-in header: account menu stays visible; only explicit Sign out logs out", async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  let logoutCalls = 0;
  let logoutMethod = "";
  let logoutCsrf = "";
  await page.route("https://auth-staging.regtechnexusai.com/api/me", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({ authenticated: true, customer: { email: "qa.customer@example.com" } })
  }));
  await page.route("https://auth-staging.regtechnexusai.com/api/csrf", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ csrf_token: "test-csrf" })
  }));
  await page.route("https://auth-staging.regtechnexusai.com/auth/logout", route => {
    logoutCalls += 1;
    logoutMethod = route.request().method();
    logoutCsrf = route.request().headers()["x-csrf-token"] || "";
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
  });
  await page.goto(productBase, { waitUntil: "domcontentloaded" });
  const authStylesheet = page.locator('link#customer-auth-account-menu-style[href*="customer-auth-ui.css"]');
  await authStylesheet.waitFor({ state: "attached" });
  assert.equal(await authStylesheet.evaluate(link => link.sheet !== null), true, "account-menu stylesheet must load as an external same-origin resource");
  const menuButton = page.locator("button.rt-shell-menu");
  await menuButton.waitFor({ state: "visible" });
  const root = page.locator("#customer-auth-control");
  const account = root.locator("details.customer-auth-account");
  const accountTrigger = account.locator("summary");
  const panel = account.locator(".customer-auth-account-panel");
  const signOut = root.locator("button[data-auth-logout]");
  await accountTrigger.waitFor({ state: "visible" });
  assert.equal((await accountTrigger.innerText()).trim(), "My Account");
  // Match the required mobile behaviour: the account details must stay hidden
  // until the user taps My Account, so email/sign-out never overlap the logo.
  assert.equal(await panel.isVisible(), false, "account panel must be hidden while My Account is closed");
  const triggerBox = await accountTrigger.boundingBox();
  assert.ok(triggerBox && triggerBox.width > 0 && triggerBox.height > 0, "account control must have a mobile hit area");
  await accountTrigger.click();
  await root.getByText("Signed in as qa.customer@example.com").waitFor({ state: "visible" });
  const panelLayout = await panel.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const trigger = el.parentElement.querySelector("summary").getBoundingClientRect();
    return { position: getComputedStyle(el).position, left: rect.left, right: rect.right,
      top: rect.top, triggerBottom: trigger.bottom, viewportWidth: innerWidth };
  });
  assert.equal(panelLayout.position, "absolute", "account panel must not participate in header flex layout");
  assert.ok(panelLayout.left >= 0 && panelLayout.right <= panelLayout.viewportWidth,
    "account panel must remain within the mobile viewport");
  assert.ok(panelLayout.top >= panelLayout.triggerBottom, "account panel must open below its trigger");
  await signOut.waitFor({ state: "visible" });
  const signOutStyle = await signOut.evaluate(el => {
    const css = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return { display: css.display, visibility: css.visibility, opacity: css.opacity,
      color: css.color, backgroundColor: css.backgroundColor, width: rect.width, height: rect.height };
  });
  assert.notEqual(signOutStyle.display, "none", "Sign out must be rendered");
  assert.equal(signOutStyle.visibility, "visible", "Sign out must be visible");
  assert.equal(signOutStyle.opacity, "1", "Sign out must not be transparent");
  assert.ok(signOutStyle.width > 0 && signOutStyle.height >= 40, "Sign out must have a usable mobile hit area");
  assert.equal(logoutCalls, 0, "opening the account menu must not log out");

  await signOut.click();
  await page.waitForFunction(() => document.querySelector("#customer-auth-control [data-auth-login]") !== null);
  assert.equal(logoutCalls, 1, "only explicit Sign out should call logout");
  assert.equal(logoutMethod, "POST", "logout must use POST");
  assert.equal(logoutCsrf, "test-csrf", "logout must carry the CSRF token");
  await context.close();
});

test("mobile signed-out account control and external styles load on public and product pages", async () => {
  const paths = ["/", "/icms-2026/pro/", "/md-ceo-performance-calculator/pro/", "/finance-operations/", "/alfiq/", "/regulatory-gap-analyzer/"];
  for (const path of paths) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    await page.route("https://auth-staging.regtechnexusai.com/api/me", route => route.fulfill({
      status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: false })
    }));
    await page.goto((base.endsWith("/") ? base.slice(0, -1) : base) + path, { waitUntil: "domcontentloaded" });
    const authStylesheet = page.locator('link#customer-auth-account-menu-style[href*="customer-auth-ui.css"]');
    await authStylesheet.waitFor({ state: "attached" });
    assert.equal(await authStylesheet.evaluate(link => link.sheet !== null), true, `Account stylesheet must load for ${path}`);
    const menuButton = page.locator("button.rt-shell-menu");
    await menuButton.waitFor({ state: "visible" });
    const accountControl = page.locator("header.rt-shell-header #customer-auth-control");
    await accountControl.waitFor({ state: "visible" });
    const login = accountControl.locator("[data-auth-login]");
    await login.waitFor({ state: "visible" });
    assert.equal((await login.innerText()).trim(), "Log in", `Log in should appear in the header for ${path}`);
    const loginBox = await login.boundingBox();
    const menuBox = await menuButton.boundingBox();
    assert.ok(loginBox && menuBox, `Both account and hamburger controls must have visible hit areas for ${path}`);
    const verticalCenterDelta = Math.abs((loginBox.y + loginBox.height / 2) - (menuBox.y + menuBox.height / 2));
    const horizontalGap = menuBox.x - (loginBox.x + loginBox.width);
    assert.ok(loginBox.x < menuBox.x && verticalCenterDelta <= 18 && horizontalGap >= -4 && horizontalGap <= 56,
      `Log in must be left of and aligned with the hamburger in the same header row for ${path}; gap=${horizontalGap}, verticalDelta=${verticalCenterDelta}`);
    assert.equal(await page.locator("nav.rt-shell-nav.is-open").count(), 0, "navigation should remain closed when Log in is visible");
    await context.close();
  }
});
