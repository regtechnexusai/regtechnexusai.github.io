'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = process.cwd();
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = rel => fs.existsSync(path.join(root, rel));

// RegTech-owned pages must no longer advertise MUKUL as an internal product.
const regtechPages = [
  'index.html',
  'creations/index.html',
  'banking-learning/digital-trade-finance/index.html',
  'fintech-intelligence-hub/digital-bank-readiness/index.html'
];
for (const rel of regtechPages) {
  const html = read(rel);
  assert.doesNotMatch(html, /href=["']\/mukul\//i, rel + ' still contains an internal MUKUL route');
  assert.doesNotMatch(html, /MUKUL Agriculture(?: Hub| Platform)?/i, rel + ' still advertises MUKUL as a RegTech-owned product');
}

// Remove the old domain's MUKUL URL from RegTech discovery and SEO inventories.
assert.doesNotMatch(read('llms.txt'), /regtechnexusai\.com\/mukul\//i, 'llms.txt still lists the old MUKUL URL');
assert.doesNotMatch(read('sitemap.xml'), /regtechnexusai\.com\/mukul\//i, 'sitemap.xml still lists the old MUKUL URL');
const seo = JSON.parse(read('seo-config.json'));
assert.ok(!Object.prototype.hasOwnProperty.call(seo.pages || {}, 'mukul/index.html'), 'SEO config still assigns MUKUL a RegTech canonical');

// Portfolio inventory must remain internally consistent after separating MUKUL.
const portfolio = read('creations/index.html');
assert.equal((portfolio.match(/class="creation-card"/g) || []).length, 4, 'Expected four RegTech-owned portfolio cards');
for (const title of ['RegTech Nexus AI', 'Travel To Know', 'AlfiQ GaaS', 'Digital Trade Finance Transformation']) {
  assert.ok(portfolio.includes(title), 'Portfolio project missing: ' + title);
}

// Safety gate: retain legacy MUKUL routes and Farm Records data until a verified
// destination, import path and user migration notice are available. No redirects
// are introduced by this staged separation change.
for (const rel of [
  'mukul/index.html',
  'mukul/knowledge/index.html',
  'mukul/knowledge/quiz.html',
  'mukul/knowledge/crop-quizzes.html',
  'mukul/farm-records/index.html',
  'mukul/farm-records/privacy.html',
  'mukul/farm-records/source-register.html',
  'mukul/international/index.html',
  'mukul/farm-records/service-worker.js'
]) assert.ok(exists(rel), 'Legacy MUKUL route or asset was removed prematurely: ' + rel);

const farm = read('mukul/farm-records/index.html');
assert.ok(farm.includes("localStorage.getItem('mukulFarmRecord')"), 'Farm Records storage key changed');
assert.ok(farm.includes("localStorage.setItem('mukulFarmRecord'"), 'Farm Records save path missing');
assert.ok(farm.includes("mukul-farm-record.csv"), 'Existing CSV export was removed');
assert.ok(farm.includes('Data stays in this browser'), 'Farm Records local-storage disclosure missing');
assert.ok(!/http-equiv=["']refresh["']/i.test(farm), 'Farm Records must not redirect before data migration is supported');

console.log('MUKUL separation static regression passed: RegTech navigation/portfolio/SEO discovery detached; legacy routes and Farm Records local data remain protected pending verified migration.');
