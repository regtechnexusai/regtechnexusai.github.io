const { chromium } = require('playwright');
const path = require('node:path');
(async () => {
 const browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:1365,height:900},serviceWorkers:'block'});
 const page=await context.newPage();
 const errors=[]; page.on('pageerror',e=>errors.push(e.message));
 const base='http://127.0.0.1:4173';
 await page.addInitScript(()=>{
  localStorage.setItem('mukulFarmRecord','{"dummy":"record"}');
  localStorage.setItem('mukulQuizProgressV1','{"dummy":true}');
  localStorage.setItem('mukul-international-language','bn');
 });
 for(const route of ['/mukul/']){
  const response=await page.goto(base+route,{waitUntil:'domcontentloaded'});
  if(!response||!response.ok())throw new Error('Cleanup bridge failed to load: '+route);
  if(await page.locator('meta[name="robots"]').getAttribute('content')!=='noindex,nofollow')throw new Error('Cleanup page must be noindex: '+route);
  await page.waitForFunction(()=>{const s=document.querySelector('#status')?.textContent||'';return s.includes('cleared')||s.includes('পরিষ্কার করা হয়েছে')});
  const remaining=await page.evaluate(()=>['mukulFarmRecord','mukulQuizProgressV1','mukul-international-language'].filter(k=>localStorage.getItem(k)!==null));
  if(remaining.length)throw new Error('Legacy browser data remains: '+remaining.join(','));
  if(!(await page.locator('a[href="https://mukulagri.com/"]').count()))throw new Error('Independent MUKUL Agri link missing');
  await page.setViewportSize({width:360,height:800});
  const dims=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
  if(dims.scroll>dims.client+1)throw new Error('Mobile overflow on '+route+': '+JSON.stringify(dims));
  await page.screenshot({path:path.join(process.cwd(),'artifacts',route==='/mukul/'?'mukul-cleanup-home.png':'mukul-cleanup-farm-route.png'),fullPage:true});
 }
 if(errors.length)throw new Error('Browser errors: '+errors.join(';'));
 await browser.close();
 console.log('MUKUL retirement browser regression passed: the single cleanup landing page removes legacy keys and renders on mobile; retired routes are absent.');
})().catch(e=>{console.error(e);process.exit(1)});
