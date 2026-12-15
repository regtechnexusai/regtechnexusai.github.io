import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

test("redirect preserves Headers entries supplied by the OAuth callback", () => {
  assert.match(worker, /const responseHeaders = new Headers\(headers\)/);
  assert.match(worker, /responseHeaders\.set\("location", location\)/);
  assert.match(worker, /return new Response\(null, \{ status: 302, headers: responseHeaders \}\)/);
  assert.doesNotMatch(worker, /headers:\s*\{\s*location,\s*"cache-control":\s*"no-store",\s*"referrer-policy":\s*"no-referrer",\s*\.\.\.headers\s*\}/);
});

test("OAuth callback appends both administrator and CSRF cookies before redirect", () => {
  assert.match(worker, /headers\.append\("set-cookie", setCookie\("__Host-rtn_admin"/);
  assert.match(worker, /headers\.append\("set-cookie", setCookie\("__Host-rtn_csrf"/);
  assert.match(worker, /return redirect\("\/", headers\)/);
});

test("authenticated homepage fetches the canonical root asset instead of /index.html", () => {
  assert.match(worker, /env\.ASSETS\.fetch\(new Request\(url,\s*request\)\)/);
  assert.doesNotMatch(worker, /env\.ASSETS\.fetch\(new Request\(new URL\("\/index\.html",\s*url\),\s*request\)\)/);
});
