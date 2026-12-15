import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const config = readFileSync(new URL("../wrangler.staging.toml", import.meta.url), "utf8");

test("staging Worker has its own Worker name", () => {
  assert.match(config, /^name = "regtech-pro-subscription-admin-staging"$/m);
  assert.doesNotMatch(config, /^name = "regtech-pro-subscription-admin"$/m);
});

test("staging Worker binds only to the isolated staging D1 database", () => {
  assert.match(config, /database_name = "regtech-pro-subscription-admin-staging"/);
  assert.match(config, /database_id = "6280aed9-eaad-4454-b3e8-c6e4c5e79f4e"/);
  assert.doesNotMatch(config, /786bdb2b-9603-4f10-8bb0-80fa671f7e1b/);
});

test("staging config has no production route or custom domain", () => {
  assert.doesNotMatch(config, /^routes?\\s*=/m);
  assert.doesNotMatch(config, /^\\s*pattern\\s*=/m);
  assert.doesNotMatch(config, /custom_domain\\s*=\\s*true/);
});

test("all Worker paths pass through the authentication handler", () => {
  assert.match(config, /run_worker_first = \\["\\/\\*"\\]/);
});

test("staging config pins the verified Owner subject and disables temporary bootstrap", () => {
  assert.match(config, /^GOOGLE_OWNER_SUB = "100628422197471447356"$/m);
  assert.match(config, /^ENABLE_OWNER_SUB_BOOTSTRAP = "false"$/m);
});
