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
  assert.doesNotMatch(html, /href=["']\/mukul\//i, rel + ' still links to the legacy MUKUL app');
  assert.doesNotMatch(html, /MUKUL Agriculture(?: Hub| Platform)?/i, rel + ' still advertises MUKUL as a RegTech-owned product');
}
assert.doesNotMatch(read('llms.txt'), /regtechnexusai\.com\/mukul\//i);
assert.doesNotMatch(read('sitemap.xml'), /regtechnexusai\.com\/mukul\//i);
const seo = JSON.parse(read('seo-config.json'));
assert.ok(!Object.prototype.hasOwnProperty.call(seo.pages || {}, 'mukul/index.html'));
const portfolio = read('creations/index.html');
assert.equal((portfolio.match(/class="creation-card"/g) || []).length, 4);
for (const title of ['RegTech Nexus AI','Travel To Know','AlfiQ GaaS','Digital Trade Finance Transformation']) assert.ok(portfolio.includes(title));

const landing = read('mukul/index.html');
assert.match(landing, /name="robots" content="noindex,nofollow"/i);
assert.match(landing, /https:\/\/mukulagri\.com\//);
assert.match(landing, /legacy Farm Records export/i);
assert.doesNotMatch(landing, /href=["']\/mukul\/(?:knowledge|international)\//i);
for (const rel of ['mukul/knowledge/index.html','mukul/knowledge/quiz.html','mukul/knowledge/crop-quizzes.html','mukul/international/index.html']) {
  assert.ok(!exists(rel), rel + ' should be retired from the public site');
}
for (const rel of ['mukul/farm-records/index.html','mukul/farm-records/privacy.html','mukul/farm-records/source-register.html','mukul/farm-records/service-worker.js']) assert.ok(exists(rel), rel + ' is required for legacy data access');
for (const rel of ['mukul/farm-records/index.html','mukul/farm-records/privacy.html','mukul/farm-records/source-register.html']) {
  assert.match(read(rel), /name="robots" content="noindex,nofollow"/i, rel + ' must not be indexed');
}
const farm = read('mukul/farm-records/index.html');
assert.match(farm, /localStorage\.getItem\('mukulFarmRecord'\)/);
assert.match(farm, /mukul-farm-record\.csv/);
assert.match(farm, /legacy-export-only/);
assert.match(farm, /Legacy export only/);
assert.match(farm, /https:\/\/mukulagri\.com\//);
assert.doesNotMatch(farm, /href=["']\/mukul\/knowledge\//i);
assert.doesNotMatch(farm, /href=["']\/mukul\/(?:#|index\.html)/i);
assert.match(farm, /#export/);
assert.match(read('mukul/farm-records/service-worker.js'), /mukul-farm-records-v0\\.8/);
console.log('MUKUL legacy retirement static regression passed: transition landing is noindex; knowledge/international pages retired; Farm Records remains read/print/CSV export only.');
