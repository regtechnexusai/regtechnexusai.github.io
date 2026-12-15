import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const staging = readFileSync(new URL("../wrangler.staging.toml", import.meta.url), "utf8");
const production = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");

test("owner sub bootstrap is disabled in staging and not enabled in production config", () => {
  assert.match(staging, /^name = "regtech-pro-subscription-admin-staging"$/m);
  assert.match(staging, /^GOOGLE_OWNER_SUB = "100628422197471447356"$/m);
  assert.match(staging, /^ENABLE_OWNER_SUB_BOOTSTRAP = "false"$/m);
  assert.doesNotMatch(staging, /786bdb2b-9603-4f10-8bb0-80fa671f7e1b/);
  assert.doesNotMatch(production, /^ENABLE_OWNER_SUB_BOOTSTRAP = "true"$/m);
  assert.match(production, /^name = "regtech-pro-subscription-admin"$/m);
  assert.match(production, /database_id = "786bdb2b-9603-4f10-8bb0-80fa671f7e1b"/);
});

test("bootstrap requires explicit staging flag and a missing owner sub", () => {
  assert.match(worker, /env\\.ENABLE_OWNER_SUB_BOOTSTRAP !== "true" \\|\\| env\\.GOOGLE_OWNER_SUB \\|\\| !oauthClientConfigured\\(env\\)/);
  assert.match(worker, /if \\(env\\.GOOGLE_OWNER_SUB\\) throw new Error\\("owner_sub_already_configured"\\)/);
});

test("bootstrap uses the existing registered callback with state, nonce and PKCE", () => {
  assert.match(worker, /OWNER_SUB_BOOTSTRAP_PREFIX \\+ nonce/);
  assert.match(worker, /code_challenge_method: "S256"/);
  assert.match(worker, /\\/auth\\/owner-sub-bootstrap/);
  assert.match(worker, /\\/auth\\/callback/);
});

test("bootstrap verifies Google signature and owner email, returns sub without creating a session", () => {
  assert.match(worker, /claims\\.email_verified !== true/);
  assert.match(worker, /email !== String\\(env\\.GOOGLE_OWNER_EMAIL\\)\\.trim\\(\\)\\.toLowerCase\\(\\)/);
  assert.match(worker, /verifyGoogleIdToken\\(tokens\\.id_token \\|\\| "", env, expectedNonce, isOwnerSubBootstrap\\)/);
  assert.match(worker, /if \\(isOwnerSubBootstrap\\) return ownerSubBootstrapPage\\(identity\\)/);
});

test("bootstrap reports only allowlisted OAuth token-exchange error codes", () => {
  assert.match(worker, /const allowed = new Set\\(\\["invalid_client", "invalid_grant", "redirect_uri_mismatch", "unauthorized_client", "invalid_request"\\]\\)/);
  assert.match(worker, /if \\(isOwnerSubBootstrap\\)\\s*return json\\(\\{ error: "Google token exchange failed\\.", code: providerError \\}, 401\\)/);
  assert.doesNotMatch(worker, /return json\\(\\{[^}]*client_secret[^}]*\\}/);
});
