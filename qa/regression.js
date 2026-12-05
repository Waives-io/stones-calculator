const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
const PORT = Number(process.env.WAIVES_QA_PORT || 8877);
const STORE_PORT = Number(process.env.WAIVES_QA_STORE_PORT || 8878);
let passed = 0;

function assert(name, condition, detail = ''){
  if(!condition) throw new Error(name + (detail ? ': ' + detail : ''));
  passed++;
  console.log('ok  ' + name);
}

function serveFiles(){
  const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
    '.webmanifest':'application/manifest+json; charset=utf-8','.png':'image/png'};
  const server = http.createServer((req,res) => {
    let rel = decodeURIComponent(req.url.split('?')[0]);
    if(rel === '/') rel = '/index.html';
    const file = path.join(ROOT, path.normalize(rel).replace(/^[\\/]+/,''));
    if(!file.startsWith(ROOT) || !fs.existsSync(file)){
      res.writeHead(404); return res.end('not found');
    }
    res.writeHead(200, {'Content-Type':types[path.extname(file)] || 'application/octet-stream',
      'Cache-Control':'no-store'});
    res.end(fs.readFileSync(file));
  });
  return new Promise(resolve => server.listen(PORT, () => resolve(server)));
}

function serveStore(){
  const mem = new Map();
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const server = http.createServer((req,res) => {
    let body=''; req.on('data',c=>body+=c); req.on('end',()=>{
      const headers={'Content-Type':'application/json','Access-Control-Allow-Origin':'*',
        'Access-Control-Allow-Methods':'GET,PUT,POST,DELETE,OPTIONS'};
      const send=(status,value)=>{res.writeHead(status,headers);res.end(JSON.stringify(value));};
      if(req.method==='OPTIONS') return send(204,{});
      const parts=req.url.split('?')[0].split('/').filter(Boolean);
      if(parts[0]!=='m') return send(404,{error:'not found'});
      if(req.method==='POST' && parts.length===1){
        let code=''; for(let i=0;i<10;i++) code+=alphabet[Math.floor(Math.random()*alphabet.length)];
        mem.set(code,body); return send(201,{code});
      }
      const code=parts[1];
      if(req.method==='GET') return mem.has(code)?send(200,{code,body:mem.get(code)}):send(404,{error:'gone'});
      if(req.method==='PUT'){mem.set(code,body);return send(200,{code});}
      if(req.method==='DELETE'){mem.delete(code);return send(200,{code,deleted:true});}
      return send(405,{error:'method'});
    });
  });
  return new Promise(resolve => server.listen(STORE_PORT, () => resolve(server)));
}

async function seed(page, withTask){
  await page.evaluate(({withTask}) => {
    const state={v:3,biz:'',groups:[{id:'g1',name:'מנהלי רכש',people:3}],tasks:[],dream:{chips:[],custom:[]}};
    if(withTask) state.tasks.push({id:'t1',name:'טיפול בהזמנות',minutes:120,freq:'day',auto:.7,on:true,gid:'g1',icon:'clip'});
    localStorage.setItem('waives.stones.v1',JSON.stringify(window.__waives.pack(state)));
  }, {withTask});
  await page.reload();
}

(async()=>{
  fs.mkdirSync(SHOTS,{recursive:true});
  const files=await serveFiles();
  const store=await serveStore();
  const browser=await chromium.launch();
  try{
    for(const viewport of [{width:390,height:844,name:'mobile-390x844'},{width:360,height:640,name:'mobile-360x640'}]){
      const context=await browser.newContext({viewport,locale:'he-IL'});
      const page=await context.newPage();
      await page.addInitScript(api=>{window.__WAIVES_API=api;},'http://localhost:'+STORE_PORT);
      await page.goto('http://localhost:'+PORT+'/');
      await page.evaluate(()=>localStorage.clear());
      await page.reload();
      assert(viewport.name+' shows welcome',await page.locator('.welcome').isVisible());
      assert(viewport.name+' hides bottom navigation',!(await page.locator('nav.bar').isVisible()));
      const fit=await page.locator('.welcome').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight+1);
      assert(viewport.name+' welcome fits without scrolling',fit);
      await page.screenshot({path:path.join(SHOTS,viewport.name+'.png'),fullPage:true});
      await page.locator('#btnNew').click();
      await page.locator('#sheetClose').click();
      assert(viewport.name+' restores welcome after closing empty task',await page.locator('.welcome').isVisible());
      if(viewport.width===390){
        await seed(page,true);
        await page.locator('#btnNew').click();
        await page.locator('#fAssign').fill('מנהלי רכש');
        await page.locator('.combo-op').filter({hasText:'מנהלי רכש'}).first().click();
        await page.locator('#sheet .chip').filter({hasText:'2 ש׳'}).first().click();
        assert('mobile selected role count stays visible',await page.locator('.combo-selected-sub').isVisible());
        assert('mobile formula fits the sheet',await page.locator('.sheet-formula').evaluate(el=>
          el.getBoundingClientRect().left>=0 && el.getBoundingClientRect().right<=innerWidth));
        await page.screenshot({path:path.join(SHOTS,'mobile-new-task-formula.png'),fullPage:true});
        await page.locator('#sheetClose').click();
        await page.locator('#navList').click();
        assert('mobile list actions remain side by side',await page.locator('.list-actions').evaluate(el=>
          getComputedStyle(el).gridTemplateColumns.split(' ').length===2));
        await page.screenshot({path:path.join(SHOTS,'mobile-list-actions.png'),fullPage:true});
      }
      await context.close();
    }

    const context=await browser.newContext({viewport:{width:1280,height:900},locale:'he-IL',
      permissions:['clipboard-read','clipboard-write']});
    const page=await context.newPage();
    await page.addInitScript(api=>{window.__WAIVES_API=api;},'http://localhost:'+STORE_PORT);
    await page.goto('http://localhost:'+PORT+'/');
    await page.evaluate(()=>localStorage.clear());
    await seed(page,true);
    assert('stored mapping survives reload',await page.locator('.row').count()===1);
    const sharedUrl=await page.evaluate(()=>window.__waives.shareUrl());
    const shared=await context.newPage();
    await shared.addInitScript(api=>{window.__WAIVES_API=api;},'http://localhost:'+STORE_PORT);
    await shared.goto(sharedUrl);
    assert('shared links still open their mapping',await shared.locator('.row').count()===1);
    await shared.close();

    await page.locator('#navSet').click();
    const settingControls=await page.locator('#fBiz,#btnRoles,#btnLibrary').evaluateAll(nodes=>nodes.map(node=>{
      const rect=node.getBoundingClientRect(); return {left:rect.left,right:rect.right,width:rect.width,height:rect.height};
    }));
    assert('settings controls share one vertical line and size',settingControls.length===3 &&
      settingControls.every(box=>Math.abs(box.left-settingControls[0].left)<1 &&
        Math.abs(box.right-settingControls[0].right)<1 && Math.abs(box.height-settingControls[0].height)<1),
      JSON.stringify(settingControls));
    await page.locator('#btnLibrary').click();
    await page.locator('#fLibAdd').fill('משימה חדשה ראשונה');
    await page.locator('#btnLibAdd').click();
    let first=await page.locator('.library-option .dream-choice span').first().textContent();
    assert('new custom suggestion is first',first==='משימה חדשה ראשונה',first);
    await page.reload();
    await page.locator('#navSet').click();
    await page.locator('#btnLibrary').click();
    first=await page.locator('.library-option .dream-choice span').first().textContent();
    assert('custom suggestion remains first after reload',first==='משימה חדשה ראשונה',first);

    await page.locator('#btnNew').click();
    await page.locator('#fFreq').selectOption('quarter');
    const frequencyLayout=await page.locator('#fFreq').evaluate(node=>{
      const css=getComputedStyle(node); return {width:node.getBoundingClientRect().width,paddingLeft:parseFloat(css.paddingLeft)};
    });
    assert('quarter frequency reserves space for its caret',frequencyLayout.width>=142 && frequencyLayout.paddingLeft>=38,
      JSON.stringify(frequencyLayout));
    await page.locator('#fFreq').selectOption('day');
    await page.locator('#fAssign').fill('מנהלי רכש');
    await page.locator('.combo-op').filter({hasText:'מנהלי רכש'}).first().click();
    assert('selected role shows three-person resource count',
      (await page.locator('.combo-selected-sub').textContent()).includes('3 עובדים/אנשים'));
    await page.locator('#sheet .chip').filter({hasText:'2 ש׳'}).first().click();
    const result=await page.locator('.sheet-result').innerText();
    const formula=await page.locator('.sheet-formula').innerText();
    assert('monthly result and label share one line',result.includes('84') && result.includes('שעות שמתפנות בחודש'),result);
    assert('formula includes every multiplier and result',
      ['120 דק׳','× 20','× 3 עובדים/ות','× 70%','= 84 שעות'].every(x=>formula.includes(x)) &&
      !formula.includes('÷ 60'),formula);
    await page.screenshot({path:path.join(SHOTS,'desktop-new-task-formula.png'),fullPage:true});
    await page.locator('#sheetClose').click();
    await page.locator('#navList').click();

    const labels=await page.locator('.list-action').allTextContents();
    assert('list has the two requested compact actions',labels.length===2 &&
      labels[0].trim()==='רעיונות למשימות' && labels[1].trim()==='קוד לענן',labels.join(' | '));
    const compact=await page.locator('.list-action').evaluateAll(nodes=>nodes.every(n=>n.getBoundingClientRect().height<=52));
    assert('list actions are compact',compact);
    await page.screenshot({path:path.join(SHOTS,'desktop-list-actions.png'),fullPage:true});
    await page.locator('#btnCloudCode').click();
    await page.locator('.codeval').waitFor();
    assert('cloud code modal is small and copyable',await page.locator('#cloudCodeCopy').isVisible());
    assert('cloud code is persisted',!!(await page.evaluate(()=>JSON.parse(localStorage.getItem('waives.stones.cloud')).code)));
    await page.screenshot({path:path.join(SHOTS,'desktop-cloud-code.png'),fullPage:true});
    await context.close();
    console.log('\n'+passed+' regression checks passed');
  } finally {
    await browser.close(); files.close(); store.close();
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
