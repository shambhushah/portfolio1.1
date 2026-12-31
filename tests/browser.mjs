// Run with the localhost preview active. All form posts in this suite are mocked.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { StringDecoder } from 'node:string_decoder';

const origin = 'http://127.0.0.1:4173';
const profile = mkdtempSync(join(tmpdir(), 'portfolio-browser-'));
const downloads = join(profile, 'downloads');
const chrome = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const child = spawn(chrome, ['--headless', '--remote-debugging-pipe', '--disable-background-networking',
  '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--user-data-dir=' + profile,
  'about:blank'], {stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe']});
let seq = 0, buffer = '', sessionId;
const pending = new Map(), errors = [];
const decoder = new StringDecoder('utf8');
child.stdio[4].on('data', data => {
  buffer += decoder.write(data);
  while (buffer.includes('\0')) {
    const idx = buffer.indexOf('\0'), obj = JSON.parse(buffer.slice(0,idx));
    buffer = buffer.slice(idx+1);
    if (obj.method === 'Runtime.exceptionThrown') errors.push(obj.params.exceptionDetails.text);
    if (pending.has(obj.id)) { pending.get(obj.id)(obj); pending.delete(obj.id); }
  }
});
function send(method, params = {}) {
  return new Promise((resolve,reject) => {
    const id = ++seq;
    pending.set(id, obj => obj.error ? reject(obj.error) : resolve(obj.result));
    child.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
  });
}
const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
async function run(expression) {
  const result = await send('Runtime.evaluate', {expression,returnByValue:true,awaitPromise:true});
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description);
  return result.result.value;
}
async function screenshot(name, full = false) {
  if (!process.env.SHOTS) return;
  const clip = full ? await run('({x:0,y:0,width:innerWidth,height:document.documentElement.scrollHeight,scale:1})') : undefined;
  const shot = await send('Page.captureScreenshot', {format:'png',captureBeyondViewport:full,clip});
  writeFileSync(join(process.env.SHOTS, name+'.png'), Buffer.from(shot.data,'base64'));
}
async function click(selector) {
  const point = await run(`(() => {
    const el=document.querySelector('${selector}');
    if (!el.closest('header')) el.scrollIntoView({block:'nearest',behavior:'instant'});
    const {x,y,width,height}=el.getBoundingClientRect();
    return {x:x+width/2,y:y+height/2};
  })()`);
  for (const type of ['mousePressed','mouseReleased']) {
    await send('Input.dispatchMouseEvent', {type,...point,button:'left',clickCount:1});
  }
}
const timer = setTimeout(() => { child.kill(); process.exit(2); }, 75000);
try {
  await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  const {targetId} = await send('Target.createTarget',{url:'about:blank'});
  sessionId = (await send('Target.attachToTarget',{targetId,flatten:true})).sessionId;
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  await send('Network.setBlockedURLs',{urls:['https://api.web3forms.com/*']});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.requests = [];
    window.reply = 'success';
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (url, options) => {
      if (new URL(url, location.href).origin === location.origin) return originalFetch(url,options);
      if (url !== 'https://api.web3forms.com/submit' || options.method !== 'POST') throw Error('unexpected request');
      const payload = JSON.parse(options.body);
      window.requests.push({...payload, access_key: Boolean(payload.access_key)});
      await new Promise(resolve=>setTimeout(resolve,140));
      if (window.reply === 'offline') throw TypeError('offline');
      return Response.json({success: window.reply === 'success'}, {status: window.reply === 'limit' ? 429 : 200});
    };
  `});
  await send('Page.navigate',{url:origin+'/?lang=en'});
  await pause(550);
  assert(await run('Array.isArray(window.requests)'), 'Form simulation must be active');
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  const sizes = [[1920,1080],[1440,900],[1366,768],[1280,720],[1024,768],[981,740],[980,720],
    [900,600],[844,390],[820,1180],[768,1024],[761,700],[760,1024],[667,375],[590,360],[561,700],
    [560,850],[430,932],[393,852],[391,840],[390,844],[375,667],[360,740],[320,568]];
  for(const [width,height] of sizes) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<=560});
    for(const lang of ['en','ja']) {
      await run(`scrollTo(0,0);document.querySelector('[data-locale=${lang}]').click();document.fonts.ready.then(()=>true)`);
      await pause(35);
      const check = await run(`({
        lang:document.documentElement.lang,overflow:document.documentElement.scrollWidth-innerWidth,
        cv:document.querySelector('#resume').href,heading:document.querySelector('h1').innerText,
        selected:document.querySelector('button[aria-pressed=true]').dataset.locale,
        loaded:document.images[0].naturalWidth,fonts:[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family),
        wrong:[...document.querySelectorAll('span[lang],p[lang]')].filter(el=>el.lang!==document.documentElement.lang&&el.getClientRects().length).length,
        overflowNodes:[...document.querySelectorAll('article,dt,dd,nav,.switch,h1,.name,.actions,p,h2,h3,footer')].filter(n=>n.scrollWidth>n.clientWidth+2).map(n=>n.nodeName+'.'+n.className)
      })`);
      assert.equal(check.lang,lang); assert.equal(check.selected,lang); assert.equal(check.overflow,0);
      if (width<=560) {
        const phone=await run(`(() => {
          const targets=[...document.querySelectorAll('nav a,.switch button,.actions a')];
          return {
            header:document.querySelector('header').offsetHeight,
            small:targets.filter(a=>a.offsetHeight<44 || a.offsetWidth<44).map(a=>a.innerText),
            rows:new Set(targets.filter(a=>a.closest('.actions')).map(a=>a.getBoundingClientRect().top)).size,
            bodySize:parseFloat(getComputedStyle(document.querySelector('.intro p[lang="${lang}"]')).fontSize)
          };
        })()`);
        assert(phone.header<=92 && phone.bodySize>=16 && !phone.small.length &&
          (width<360 || phone.rows===1), JSON.stringify({width,lang,phone}));
      }
      if (width <= 980) {
        assert(await run("document.querySelector('#education dd').clientWidth >= document.querySelector('#education dl').clientWidth-2"));
      }
      assert.deepEqual(check.overflowNodes, []); assert.equal(check.wrong,0); assert(check.loaded>0);
      assert(check.fonts.includes('Inter')); assert(check.fonts.includes(lang==='ja'?'Noto Serif JP':'Newsreader'));
      const filename = lang==='ja'?'Shambhu_Shah_Resume_jp.pdf':'Shambhu_Shah_Resume.pdf';
      assert(check.cv.endsWith('/cv/'+filename));
      const resume = await run(`(() => {
        const link=document.querySelector('#resume'), rect=link.getBoundingClientRect();
        const preview=document.querySelector('.cv-preview'), viewRect=preview.getBoundingClientRect();
        const primary=document.querySelector('.actions .primary').getBoundingClientRect();
        return {lang:link.hreflang, download:link.hasAttribute('download'), type:link.type,
          preview:preview.href===link.href && preview.hreflang===link.hreflang &&
            !preview.hasAttribute('download') && preview.target==='_blank' && preview.relList.contains('noopener'),
          detail:preview.innerText.includes('PDF · 1'+(link.hreflang==='ja'?'ページ':' page')),
          aligned:Math.abs(rect.top-primary.top)<1 && viewRect.top===rect.top &&
            viewRect.height>=44 && rect.height>=44 && rect.right<=innerWidth};
      })()`);
      assert.deepEqual(resume,{lang,download:true,type:'application/pdf',preview:true,detail:true,aligned:true},
        JSON.stringify({width,lang,resume}));
      if (width===1440 || width===390) {
        const file = join(downloads,filename);
        const original = readFileSync(join('cv',filename));
        assert.equal(original.subarray(0,5).toString(),'%PDF-');
        await click('.cv-preview');
        let tab;
        for (let i=0; i<60 && !tab; i++) {
          await pause(40);
          tab = (await send('Target.getTargets')).targetInfos.find(t=>t.type==='page' && t.url===check.cv);
        }
        assert(tab && !existsSync(file), 'Preview must open the CV in a new tab');
        await send('Target.closeTarget',{targetId:tab.targetId});
        await send('Page.bringToFront');
        await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
        await click('#resume');
        for (let i=0; i<100 && !existsSync(file); i++) await pause(40);
        assert(readFileSync(file).equals(original), 'Downloaded CV differs from '+filename);
        unlinkSync(file);
        assert.equal(await run('location.pathname'),'/');
        console.log('Verified PDF preview and download',width,lang);
      }
      const profiles = await run(`[...document.querySelectorAll('.profiles a')].map(link=>{
        const glyph=link.querySelector('svg').getBBox(), r=link.getBoundingClientRect();
        return [link.getAttribute('aria-label'),link.href,
          link.target==='_blank' && link.relList.contains('noopener') && link.relList.contains('noreferrer'),
          glyph.width>0 && glyph.height>0 && r.width>=44 && r.height>=44 && r.left>=0 && r.right<=innerWidth+1];
      })`);
      const expectedProfiles = [
        ['GitHub','https://github.com/shambhushah',true,true],
        ['LinkedIn','https://www.linkedin.com/in/shambhu-shah455/',true,true]
      ];
      assert.deepEqual(profiles,[...expectedProfiles,...expectedProfiles]);
      const brochure = await run(`(() => {
        const link = document.querySelector('#work a[type="application/pdf"]');
        const rect = link.getBoundingClientRect();
        return [link.href, link.hreflang, link.target, link.relList.contains('noopener'),
          rect.height >= 44 && rect.left >= 0 && rect.right <= innerWidth,
          link.innerText.includes(document.documentElement.lang === 'ja' ? '製品カタログ' : 'Japanese PDF')];
      })()`);
      assert.deepEqual(brochure,['https://www.tex.nipponsteel.com/pdf/4822/','ja','_blank',true,true,true]);
      const capture = [1440,1366,820,768,390,320].includes(width);
      if(capture) await screenshot('hero-'+width+'-'+lang);
      if(capture) await screenshot('page-'+width+'-'+lang, true);
      const projects = await run(`[...document.querySelectorAll('.selected article')].map(article =>
        ({id:article.id, name:article.querySelector('h3').innerText, text:article.innerText}))`);
      const tourism = projects.find(item => item.id==='tourism');
      const game = projects.find(item => item.id==='letter-rain');
      assert.equal(game?.name, 'Letter Rain');
      assert(game.text.includes(lang==='ja'?'Letter Rainで遊ぶ':'Play Letter Rain'));
      assert(await run(`(() => {
        const link=document.querySelector('#letter-rain a');
        return link.href==='https://letter-rain-with-pip.stilllapwing512.chatgpt.site/' &&
          link.target==='_blank' && link.relList.contains('noopener') && link.offsetHeight>=44;
      })()`));
      const homestay = projects.find(item => item.name.includes(lang==='ja'?'民泊':'Homestay'));
      assert(tourism?.name && homestay && tourism.id!==homestay.id);
      assert(tourism.name.includes(lang==='ja'?'小豆島':'Shodoshima'));
      assert(await run(`(() => {
        const link=document.querySelector('#tourism a');
        return link.href==='https://www.yogastudiomoriq.com/?section=videos#videos' &&
          link.target==='_blank' && link.relList.contains('noopener') && link.offsetHeight>=44;
      })()`));
      assert(!projects.some(item => /college feedback|大学向けフィードバック/i.test(item.text)));
      if (capture) {
        await run("document.querySelector('#tourism').scrollIntoView({block:'center',behavior:'instant'})");
        await pause(32);
        await screenshot('tourism-'+width+'-'+lang);
      }
      if (lang==='en') assert(check.fonts.includes('Space Grotesk'));
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
      await run('scrollTo(0,document.body.scrollHeight)');
      await pause(32);
      const nav = await run(`(() => {
        const header=document.querySelector('header').getBoundingClientRect();
        const links=[...document.querySelectorAll('nav a')];
        return {top:header.top,height:header.height,rows:new Set(links.map(a=>a.offsetTop)).size,
          reachable:links.every(link=>{
            const r=link.getBoundingClientRect();
            return r.height>=44 && link.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
          })};
      })()`);
      assert(nav.top===0 && nav.reachable && nav.rows===1,JSON.stringify({width,height,lang,nav}));
      if(capture) await screenshot('scrolled-'+width+'-'+lang);
      for(const id of ['education','experience','skills','work']){
        await click('nav a[href="#'+id+'"]');
        // A tab returning from the PDF viewer may need extra frames to settle.
        for (let attempt=0; attempt<12; attempt++) {
          await pause(25);
          if (await run(`document.querySelector('nav [aria-current]')?.hash==='#${id}'`)) break;
        }
        const state=await run(`(() => {
          const section=document.getElementById('${id}').getBoundingClientRect();
          const bar=document.querySelector('header').getBoundingClientRect();
          return {current:document.querySelector('nav [aria-current]')?.hash,below:section.top>=bar.bottom-1&&section.top<innerHeight,top:bar.top,
            hash:location.hash,focus:document.activeElement.id,animations:document.querySelector('.section-progress').getAnimations().length};
        })()`);
        assert(state.top===0 && state.below && state.current==='#'+id,JSON.stringify({width,height,lang,id,state}));
        assert(!state.hash && state.focus===id && state.animations===0,JSON.stringify({width,height,lang,id,state}));
        if(id==='work'&&capture) await screenshot('work-'+width+'-'+lang);
      }
      await click('.name');
      await pause(24);
      assert.equal(await run('scrollY'),0);
      await click('nav [data-contact]');
      await pause(24);
      const modal = await run(`(() => {
        const d = document.querySelector('dialog'), r=d.getBoundingClientRect();
        return {open:d.open,overflow:d.scrollWidth-d.clientWidth,height:r.height,content:d.scrollHeight,
          inside:r.left>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&r.top>=-1,
          hidden:!!d.querySelector('form').hidden,
          topic:d.querySelector('select').selectedOptions[0].textContent,
          visible:[...d.querySelectorAll('label')].every(label=>label.clientWidth>0)};
      })()`);
      assert(modal.open&&modal.inside&&modal.visible&&!modal.hidden);
      assert.equal(modal.overflow,0); assert.equal(modal.topic,lang==='ja'?'選択してください':'Select a topic');
      if(capture) await screenshot('form-'+width+'-'+lang);
      await click('[type=submit]');
      assert.equal(await run("document.querySelectorAll('[aria-invalid=true]').length"),5);
      assert.equal(await run('document.activeElement.name'),'name');
      const empty = await run(`(() => {
        const dialog=document.querySelector('dialog');
        const missing=[...dialog.querySelectorAll('small.missing:not([hidden])')];
        const label=dialog.querySelector('label').getBoundingClientRect();
        return {
          height:dialog.getBoundingClientRect().height,content:dialog.scrollHeight,
          visible:label.top>=dialog.querySelector('.sheet-head').getBoundingClientRect().bottom-1,
          count:missing.length,
          aligned:missing.every(error=>{
            const r=error.getBoundingClientRect(), field=error.closest('.field');
            const input=field.querySelector('[required]'), title=field.querySelector('label');
            return error.innerText==='${lang==='ja'?'必須です':'Required'}' &&
              title.control===input && input.getAttribute('aria-describedby')===error.id &&
              r.left>=title.getBoundingClientRect().right && r.bottom<=input.getBoundingClientRect().top;
          })
        };
      })()`);
      assert(empty.height===modal.height && empty.content===modal.content &&
        empty.visible && empty.count===5 && empty.aligned,JSON.stringify({width,height,lang,modal,empty}));
      if(capture) await screenshot('errors-'+width+'-'+lang);
      const typing = await run(`(() => {
        const dialog=document.querySelector('dialog'), form=dialog.querySelector('form');
        const email=form.elements.email, link=form.elements.document_link;
        const send=form.querySelector('[type=submit]');
        const height=dialog.scrollHeight, top=send.offsetTop;
        function check(field,value,expected) {
          field.value=value;
          field.dispatchEvent(new Event('input',{bubbles:true}));
          const error=document.getElementById(field.name+'-error');
          return dialog.scrollHeight===height && send.offsetTop===top && dialog.scrollWidth===dialog.clientWidth &&
            (expected ? !error.hidden && error.innerText.includes(expected) &&
              error.getBoundingClientRect().bottom<=field.getBoundingClientRect().top :
              error.hidden && !field.hasAttribute('aria-invalid'));
        }
        const partial=['a','a@','a@example','a@example.'].every(value=>check(email,value,'a@example.com'));
        const complete=check(email,'a@example.com','');
        link.value='bad link';
        form.requestSubmit();
        const badLink=check(link,'https://','https://');
        const corrected=check(link,'https://example.com','');
        form.reset();
        return {partial,complete,badLink,corrected};
      })()`);
      assert(Object.values(typing).every(Boolean),JSON.stringify({width,height,lang,typing}));
      assert.equal(await run('requests.length'),0);
      await click('dialog .close');
      assert(await run("!document.querySelector('dialog').open && document.activeElement.matches('nav [data-contact]')"));
      await run("document.querySelectorAll('[aria-invalid]').forEach(e=>{e.removeAttribute('aria-invalid');e.removeAttribute('aria-describedby');e.nextElementSibling.hidden=true})");
    }
    console.log('Checked both languages',width,height);
  }
  for(const [width,height,lang] of [[1366,768,'en'],[820,1180,'ja'],[390,844,'ja'],[320,568,'en']]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<=560});
    await run('scrollTo(0,0)');
    await click('[data-locale='+lang+']');
    for(const anchor of ['work','skills','experience','top']) {
      await click('a[href="#'+anchor+'"]');
      await pause(40);
      assert(await run(`!location.hash && document.getElementById('${anchor}').getBoundingClientRect().top<innerHeight`));
    }
    await click('.actions .primary');
    await click('summary');
    assert(await run("document.querySelector('details').open"));
    await click('summary');
    assert(await run("!document.querySelector('details').open"));
    await click('footer [data-contact]');
    await run(`window.f=document.querySelector('form');window.d=document.querySelector('dialog');
      f.elements.name.value='   '; f.elements.email.value='broken@'; f.elements.document_link.value='javascript:alert(1)';
      f.requestSubmit();`);
    assert.equal(await run("document.querySelectorAll('[aria-invalid=true]').length"),6);
    assert(await run(`document.querySelectorAll('small.missing:not([hidden])').length===4 &&
      document.querySelector('#email-error').innerText.includes('a@example.com') &&
      document.querySelector('#document_link-error').innerText.includes('https://')`));
    assert(await run(`(() => {
      const email=f.elements.email, error=document.getElementById('email-error');
      email.value=''; email.dispatchEvent(new Event('input'));
      if (error.textContent!=='${lang==='ja'?'必須です':'Required'}') return false;
      email.value='contact@example.com'; email.dispatchEvent(new Event('input'));
      return error.hidden && !email.hasAttribute('aria-describedby') && !email.hasAttribute('aria-invalid');
    })()`));
    await run(`f.elements.name.value='Test'; f.elements.email.value='contact@example.com'; f.elements.subject.value='Job opening';
      f.elements.inquiry.selectedIndex=1; f.elements.message.value='  テスト message  '; f.elements.document_link.value='https://example.com/job';`);
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await pause(40);
    assert(await run('!d.open'));
    await click('footer [data-contact]');
    assert.equal(await run('f.elements.subject.value'),'Job opening');
    await run("requests.length=0;f.elements.botcheck.checked=true;f.requestSubmit();f.elements.botcheck.checked=false");
    assert.equal(await run('requests.length'),0);
    for(const mode of ['offline','limit','rejected','success']) {
      await run(`reply='${mode}';f.requestSubmit();f.requestSubmit()`);
      assert(await run("f.querySelector('button').disabled"));
      await pause(210);
      if(mode!=='success') {
        assert(await run("!f.querySelector('.failure').hidden&&f.elements.subject.value==='Job opening'&&!f.querySelector('button').disabled"));
      }
    }
    assert.equal(await run('requests.length'),4);
    assert(await run(`requests.every(r=>r.access_key&&r.email==='contact@example.com'&&r.subject==='Job opening'&&
      r.name==='Test'&&r.message==='テスト message'&&r.document_link==='https://example.com/job'&&r.inquiry==='${lang==='ja'?'採用・求人':'Job opportunity'}')`));
    assert(await run("f.hidden&&!d.querySelector('.confirmation').hidden&&f.elements.email.value===''"));
    await click('dialog .confirmation button');
    assert(await run('!d.open&&!f.hidden'));
    console.log('Navigation, disclosures, validation, draft, success and errors',width,lang);
  }
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  for (const [width,height] of [[1366,768],[820,1180],[390,844],[320,568]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<=560});
    await run(`document.getElementById('skills').scrollIntoView({behavior:'instant'})`);
    await pause(40);
    const before=await run("document.getElementById('skills').getBoundingClientRect().top");
    await click('[data-locale=ja]');
    await pause(420);
    const changed=await run(`({
      lang:document.documentElement.lang,
      top:document.getElementById('skills').getBoundingClientRect().top,
      resume:document.querySelector('#resume').hreflang,
      indicator:parseFloat(getComputedStyle(document.querySelector('.switch'),'::after').left)
    })`);
    assert(changed.lang==='ja' && changed.resume==='ja' && changed.indicator>40 &&
      Math.abs(before-changed.top)<2,JSON.stringify({width,before,changed}));
    await run("window.scrollTo({top:document.body.scrollHeight,behavior:'instant'})");
    for (const lang of ['en','ja','en']) {
      await click('[data-locale='+lang+']');
      await pause(50);
    }
    await pause(420);
    assert(await run(`document.documentElement.lang==='en' && document.querySelector('#resume').hreflang==='en'
      && document.querySelector('[data-locale=en]').getAttribute('aria-pressed')==='true'
      && new URL(location.href).searchParams.get('lang')==='en'
      && Math.abs(document.documentElement.scrollHeight-innerHeight-scrollY)<2`), 'Rapid language switch at '+width);
    // Closing during entry must reverse from the current opacity without a jump.
    const motion=await run(`(async () => {
      const trigger=document.querySelector('footer [data-contact]');
      const start=scrollY;
      const opacity=()=>Number(getComputedStyle(d).opacity);
      const sample=()=>new Promise(resolve=>requestAnimationFrame(resolve));
      trigger.focus({preventScroll:true});
      trigger.click();
      const t=performance.now();
      while (opacity()<.3 && performance.now()-t<600) await sample();
      const before=opacity();
      d.querySelector('.close').click();
      const after=opacity();
      while (d.open && performance.now()-t<1100) await sample();
      return {before,after,closed:!d.open,position:scrollY-start,focus:document.activeElement===trigger};
    })()`);
    assert(motion.before>0 && motion.before<1 && Math.abs(motion.before-motion.after)<.05 &&
      motion.closed && motion.focus && !motion.position,JSON.stringify({width,motion}));
    await click('nav [data-contact]');
    await pause(350);
    for(const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await pause(80);
    assert(await run(`d.open && Number(getComputedStyle(d).opacity)>0 && Number(getComputedStyle(d).opacity)<1`));
    await pause(220);
    assert(await run("!d.open && document.activeElement.matches('nav [data-contact]')"));
    console.log('Contact opening, interrupted close, Escape and focus return',width);
    console.log('Language transition, scroll position and rapid taps',width);
  }
  await click('nav a[href="#work"]');
  await pause(1250);
  assert(await run(`document.querySelector('nav [aria-current]')?.hash==='#work' &&
    document.getElementById('work').getBoundingClientRect().top>=document.querySelector('header').offsetHeight-1`));
  await run("document.querySelector('nav [data-contact]').click()");
  await pause(320);
  assert(await run('d.open'));
  for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x:8,y:5,button:'left',clickCount:1});
  await pause(300);
  assert(await run('!d.open'));
  await send('Page.navigate',{url:origin+'/'});
  await pause(320);
  assert.equal(await run('document.documentElement.lang'),'en');
  // The section changes immediately. The progress line is visual feedback only.
  const startUrl = await run('location.href');
  await click('nav a[href="#work"]');
  await pause(70);
  assert(await run(`document.activeElement.id==='work' &&
    document.querySelector('.section-progress').getAnimations().length===1`));
  const workY = await run('scrollY');
  await click('nav a[href="#skills"]');
  await click('nav a[href="#education"]');
  await pause(420);
  assert.equal(await run('location.href'),startUrl);
  assert(await run(`document.querySelector('nav [aria-current]').hash==='#education' &&
    document.querySelector('.section-progress').getAnimations().length===0 &&
    getComputedStyle(document.querySelector('.section-progress')).opacity==='0'`));
  await run('history.go(-2)');
  await pause(250);
  assert(await run(`Math.abs(scrollY-${workY})<2 && document.querySelector('nav [aria-current]').hash==='#work'`));
  await run('history.forward()');
  await pause(250);
  assert.equal(await run('document.querySelector("nav [aria-current]").hash'),'#skills');
  await send('Page.navigate',{url:origin+'/?lang=ja#experience'});
  await pause(450);
  assert(await run(`document.documentElement.lang==='ja' &&
    document.querySelector('nav [aria-current]').hash==='#experience'`));
  console.log('Section progress, stable URL, rapid clicks, history and deep links');
  assert.deepEqual(errors,[]);
  console.log('All browser checks passed. No live form submissions.');
} finally {clearTimeout(timer);child.kill();}
