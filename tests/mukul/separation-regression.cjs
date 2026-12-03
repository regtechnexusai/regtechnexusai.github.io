'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = process.cwd();
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = rel => fs.existsSync(path.join(root, rel));

const regtechPages = ['index.html','creations/index.html','banking-learning/digital-trade-finance/index.html','fintech-intelligence-hub/digital-bank-readiness/index.html'];
for (const rel of regtechPages) {
  const html = read(rel);
  assert.doesNotMatch(html, /href=["']\/mukul\//i, rel + ' still links to legacy MUKUL');
  if (rel !== 'creations/index.html') {
    assert.doesNotMatch(html, /MUKUL Agriculture(?: Hub| Platform)?/i, rel + ' unexpectedly advertises the independent MUKUL brand');
  }
}
assert.doesNotMatch(read('llms.txt'), /regtechnexusai\.com\/mukul\//i);
assert.doesNotMatch(read('sitemap.xml'), /regtechnexusai\.com\/mukul\//i);
const seo = JSON.parse(read('seo-config.json'));
assert.ok(!Object.prototype.hasOwnProperty.call(seo.pages || {}, 'mukul/index.html'));
const portfolio = read('creations/index.html');
assert.equal((portfolio.match(/class="creation-card"/g) || []).length, 5);
for (const title of ['RegTech Nexus AI','Travel To Know','AlfiQ GaaS','Digital Trade Finance Transformation','MUKUL Agriculture Hub']) assert.ok(portfolio.includes(title));
assert.match(portfolio, /href="https:\/\/mukulagri\.com\//i, 'MUKUL must link to its independent domain');
assert.doesNotMatch(portfolio, /href=["']\/mukul\//i, 'Creation Page must not link to the retired legacy MUKUL app route');

for (const rel of ['mukul/index.html','mukul/farm-records/index.html']) {
  const html = read(rel);
  assert.match(html, /name="robots" content="noindex,nofollow"/i, rel + ' must be noindex');
  assert.match(html, /https:\/\/mukulagri\.com\//i, rel + ' must link to the independent MUKUL Agri');
  for (const key of ['mukulFarmRecord','mukulQuizProgressV1','mukul-international-language']) assert.ok(html.includes(key), rel + ' must clean legacy key ' + key);
  assert.match(html, /caches\.keys\(\)/, rel + ' must clear old cache');
  assert.match(html, /getRegistrations\(\)/, rel + ' must unregister legacy service worker');
  assert.match(html, /mukul-farm-records-/, rel + ' must target only legacy cache');
}
// The farm-records index is intentionally retained as a noindex cleanup bridge
// that clears device-local demo data and redirects users to mukulagri.com.
// It is validated above and must not be included in the retired-route absence list.
for (const rel of ['mukul/farm-records/privacy.html','mukul/farm-records/service-worker.js','mukul/farm-records/source-register.html','mukul/knowledge/index.html','mukul/knowledge/quiz.html','mukul/knowledge/crop-quizzes.html','mukul/international/index.html']) {
  assert.ok(!exists(rel), rel + ' should be retired');
}
console.log('MUKUL full-retirement static regression passed: old app routes removed and device-local cleanup bridge installed.');
