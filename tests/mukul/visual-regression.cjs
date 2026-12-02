const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1365, height: 900 }, acceptDownloads: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  fs.mkdirSync(path.join(process.cwd(), 'artifacts'), { recursive: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const base = 'http://127.0.0.1:4173';

  let response = await page.goto(base + '/mukul/', { waitUntil: 'domcontentloaded' });
  if (!response || !response.ok()) throw new Error('Transition page did not load');
  if (!(await page.title()).includes('MUKUL has moved')) throw new Error('Transition page title missing');
  if (!(await page.locator('a[href="https://mukulagri.com/"]').count())) throw new Error('Independent MUKUL destination link missing');
  if (!(await page.locator('a[href="/mukul/farm-records/"]').count())) throw new Error('Legacy export link missing');
  if (await page.locator('meta[name="robots"]').getAttribute('content') !== 'noindex,nofollow') throw new Error('Transition page must be noindex');
  await page.setViewportSize({ width: 360, height: 800 });
  const landingWidth = await page.evaluate(() => ({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
  if (landingWidth.scroll > landingWidth.client + 1) throw new Error('Transition page has mobile horizontal overflow: ' + JSON.stringify(landingWidth));
  await page.screenshot({ path: path.join(process.cwd(), 'artifacts', 'mukul-retirement-mobile.png'), fullPage: true });

  await page.addInitScript(() => {
    localStorage.setItem('mukulFarmRecord', JSON.stringify({
      district:'Khulna',upazila:'Dighalia',crop:'Rice',season:'Aman',area:'5',areaUnit:'shotok',
      lab:'Regression sample',soil_ph:'6.5',_savedAt:'2026-12-02T10:00:00.000Z'
    }));
  });
  response = await page.goto(base + '/mukul/farm-records/', { waitUntil: 'domcontentloaded' });
  if (!response || !response.ok()) throw new Error('Legacy Farm Records export page did not load');
  if (!(await page.locator('body').evaluate(el => el.classList.contains('legacy-export-only')))) throw new Error('Farm Records is not in export-only mode');
  if (!(await page.locator('#export').isVisible())) throw new Error('CSV export control is not visible');
  if (await page.locator('#farm-form').isVisible()) throw new Error('Farm data entry form must be hidden during retirement');
  if (await page.locator('#delete').isVisible()) throw new Error('Delete control must be hidden during retirement');
  const summary = await page.locator('#summary').innerText();
  if (!summary.includes('Khulna') || !summary.includes('Dighalia') || !summary.includes('Rice')) throw new Error('Stored legacy data did not render in summary: ' + summary);
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#export').click()]);
  if (download.suggestedFilename() !== 'mukul-farm-record.csv') throw new Error('Unexpected export filename: ' + download.suggestedFilename());
  const target = path.join(process.cwd(), 'artifacts', download.suggestedFilename());
  await download.saveAs(target);
  const csv = fs.readFileSync(target, 'utf8');
  for (const value of ['district','Khulna','Dighalia','Rice','6.5']) if (!csv.includes(value)) throw new Error('CSV export missing expected value: ' + value);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const farmWidth = await page.evaluate(() => ({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
  if (farmWidth.scroll > farmWidth.client + 1) throw new Error('Farm Records export page has mobile horizontal overflow: ' + JSON.stringify(farmWidth));
  await page.screenshot({ path: path.join(process.cwd(), 'artifacts', 'mukul-export-mobile.png'), fullPage: true });
  if (errors.length) throw new Error('Browser errors: ' + errors.join('; '));
  await browser.close();
  console.log('MUKUL retirement browser regression passed: landing, noindex, mobile layout, retained localStorage data, and CSV download.');
})().catch(error => { console.error(error); process.exit(1); });
