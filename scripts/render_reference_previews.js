const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:900},deviceScaleFactor:1});
  const catalog=JSON.parse(fs.readFileSync(path.join(root,'data/blocks.json'),'utf8'));
  const global=fs.readFileSync(path.join(root,'data/codes/b00_0.txt'),'utf8');
  const captures=[];
  for(const b of catalog.groups.flatMap(g=>g.blocks)){
    if(b.slug==='b00')continue;
    if(process.argv[2] && b.slug!==process.argv[2]){captures.push({name:b.name,file:b.variants[0].preview});continue;}
    await page.goto('about:blank');
    const code=fs.readFileSync(path.join(root,'data',b.variants[0].code),'utf8');
    await page.setContent('<!doctype html><html lang="ru"><head><meta charset="utf-8">'+global+'<style>body{margin:0;background:#f5f5f8;font-family:Arial,sans-serif}</style></head><body><div id="__next"><div>'+code+'</div></div></body></html>',{waitUntil:'domcontentloaded'});
    await page.evaluate(()=>Promise.race([Promise.all(Array.from(document.images).map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.onload=resolve;img.onerror=resolve;}))),new Promise(resolve=>setTimeout(resolve,10000))]));
    if(b.slug==='b14') await page.waitForFunction(()=>document.querySelector('.swiper-initialized'),null,{timeout:20000});
    const name='reference-'+b.slug+'.png';
    await page.locator('section.coral').first().screenshot({path:path.join(root,'img/blocks',name),animations:'disabled'});
    b.variants[0].preview=name;
    captures.push({name:b.name,file:name});
    console.log(b.slug+' captured');
  }
  fs.writeFileSync(path.join(root,'data/blocks.json'),JSON.stringify(catalog,null,2)+'\n');
  await page.setViewportSize({width:1200,height:1400});
  await page.goto('http://127.0.0.1:8766/');
  await page.setContent('<html><body style="margin:0;font:16px Arial;display:grid;grid-template-columns:1fr 1fr;gap:20px;background:#ddd">'+captures.map(c=>'<div><h3>'+c.name+'</h3><img style="width:570px;max-height:330px;object-fit:contain;object-position:top;background:#f5f5f8" src="http://127.0.0.1:8766/img/blocks/'+c.file+'"></div>').join('')+'</body></html>');
  await page.screenshot({path:path.join(root,'docs/reference-previews.png'),fullPage:true});
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
