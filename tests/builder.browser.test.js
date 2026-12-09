const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
(async () => {
  const browser = await chromium.launch({channel:'msedge', headless:true});
  const page = await browser.newPage({viewport:{width:1440,height:1000}});
  const errors=[];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg=>{if(msg.type()==='error')console.log('BROWSER',msg.text());});
  await page.route('**/assets/builder.js', async route => {
    let code=fs.readFileSync(path.join(__dirname,'../assets/builder.js'),'utf8');
    code=code.replace(/\}\)\(\);\s*$/, 'window.__test={applyCodeEdit,copyPiece,copyGroup,copyAll,pieceHtml,defaults,state,renderBlockHtml,pieces,fullCode,assemble,renderPanels,importFromText,refreshAll,loadTemplates,blockFromSection,applyTemplateSteps,docxToText,restoreSaved,canExport,shellDoc,documentCode:()=>globalCss+fullCode(),splitAddCut,splitRemoveCut,splitSetKind,getImport:()=>({tzState,importMap})};})();');
    await route.fulfill({contentType:'application/javascript',body:code});
  });
  await page.goto('http://127.0.0.1:8766/',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__test);
  await page.evaluate(()=>window.__test.loadTemplates());
  const formatting=await page.evaluate(()=>{
    const format=CoralAssembler.formatCode;
    const raw='<div class="wrapper mt-1"><section class="coral">\n\t\n\n<div>\n\n<p>A<a href="#x">link</a>end <b>bold</b>.</p><p>Next</p>\n\n<div class="panel__buttons">\n<a href="#">Button</a>\n\n\n</div>\n</div></section><section class="coral"><div class="card__item"><p>One</p></div><div class="card__item"><p>Two</p></div></section></div>';
    const output=format(raw);
    const merged=format('<style>.x{color:red}</style><style>.x{color:blue}</style><div class="x">X</div>');
    if((merged.match(/<style>/g)||[]).length!==1 || merged.indexOf('color:red')>merged.indexOf('color:blue'))throw new Error('Style blocks must merge in cascade order');
    const media=format('<style>.x{color:red}</style><style media="print">.x{color:black}</style><style>.x{color:blue}</style>');
    if(!media.includes('<style media="print">') || media.indexOf('color:black')>media.indexOf('color:blue'))throw new Error('Conditional styles lost their attributes');
    if(format('&lt;tag&gt; &amp; text')!=='&lt;tag&gt; &amp; text')throw new Error('Escaped text changed');
    if(format('<div><a>A</a><a>B</a> <a>C</a></div>').includes('</a> <a>B'))throw new Error('Adjacent links gained a space');
    const protectedCode='<script>const text = `a\n\n\nb`;<'+'/script><style>.a::after { content: "a  b"; }</style><pre>  a\n\n\n  b</pre><textarea>  a\n\n\n  b</textarea>';
    const protectedOutput=format(protectedCode);
    const parse=s=>{const t=document.createElement('template');t.innerHTML=s;return t.content;};
    const before=parse(protectedCode),after=parse(protectedOutput);
    const kinds=['banner','text','contacts','cards','grid','panel','textpanel','slider','table','bigimage','tabs','climate','seolinks','faq','accordion','hotelgrid','hotels'];
    const failures=[];
    const signature=s=>Array.from(parse(s).querySelectorAll('*')).map(n=>[n.tagName,Array.from(n.attributes).map(a=>[a.name,a.value]),n.children.length?null:n.textContent.replace(/\s+/g,' ').trim()]);
    for(const kind of kinds){
      const T=window.__test,html=T.renderBlockHtml({kind,slots:T.defaults(kind)},'');
      const formatted=format(html);
      if(JSON.stringify(signature(html))!==JSON.stringify(signature(formatted)))failures.push(kind+': content changed');
      if(/\n[ \t]*\n[ \t]*\n/.test(formatted))failures.push(kind+': excessive blank lines');
      if(format(formatted)!==formatted)failures.push(kind+': not idempotent');
    }
    return {output,idempotent:format(output)===output,protectedEqual:Array.from(before.children).every((n,i)=>n.outerHTML===after.children[i].outerHTML),failures};
  });
  assert.ok(formatting.output.includes('    <div>\n      <p>A<a href="#x">link</a>end <b>bold</b>.</p>\n      <p>Next</p>'));
  assert.ok(formatting.output.includes('</section>\n\n  <section'));
  assert.ok(formatting.output.includes('</div>\n\n    <div class="card__item">'));
  assert.ok(!/\n[ \t]*\n[ \t]*\n/.test(formatting.output));
  assert.equal(formatting.idempotent,true);assert.equal(formatting.protectedEqual,true);assert.deepEqual(formatting.failures,[]);
  const copies=await page.evaluate(async()=>{
    const T=window.__test, format=CoralAssembler.formatCode;
    T.state.blocks=[{kind:'panel',slots:T.defaults('panel')},{kind:'cards',slots:T.defaults('cards'),_tight:true},{kind:'text',slots:{paragraphs:['Следующая группа']}}];
    const copied=[],win={navigator:{clipboard:{writeText:s=>{copied.push(s);return Promise.resolve();}}}};
    const btn=document.createElement('button');
    T.copyPiece(0,btn,win);T.copyGroup(0,btn,win);T.copyAll(btn,win);
    const group=new DOMParser().parseFromString(copied[1],'text/html');
    if(group.querySelectorAll('section.coral').length!==2 || !group.querySelector('section.coral.mt-24') || copied[1].includes('Следующая группа'))throw new Error('Group copy must contain only joined sections');
    const expected=[0,1,2].map((_,i)=>i===2?T.fullCode():null);
    const t=document.createElement('template');t.innerHTML=T.pieceHtml(T.pieces()[0],0,true,null);
    const displayed=t.content.querySelector('textarea').value;
    const catalog=await (await fetch('data/blocks.json')).json();
    const failures=[];
    for(const code of copied){
      if((code.match(/<style>/g)||[]).length>1)failures.push('Export must have at most one style element');
      if(code.includes('<div class="wrapper mt-1">'))failures.push('Extra wrapper in clipboard');
      if(code.includes('One wrapper is one semantic group'))failures.push('Generated comment remains');
      if((code.match(/\.wrapper\.mt-1 > section\.coral/g)||[]).length!==0)failures.push('Grouping belongs only in global styles');
    }
    const saved='<div class="wrapper mt-1"><section class="coral" id="saved"><p>Manual text</p></section></div>';
    T.state.blocks=[{kind:'text',slots:T.defaults('text'),override:saved}];
    const savedCode=T.fullCode();
    const previewCode=T.assemble(T.pieces(),true);
    if(!savedCode.startsWith('<section class="coral" id="saved">') || !savedCode.includes('Manual text') || previewCode.includes('class="wrapper mt-1"'))failures.push('Legacy wrapper still appears');
    const placeholder=await (await fetch('data/templates/structure/hotels.txt')).text();
    if(placeholder.includes('<!--'))failures.push('Placeholder comments remain');
    for(const b of catalog.groups.flatMap(g=>g.blocks)){
      const raw=await (await fetch('data/'+b.variants[0].code)).text();
      const formatted=format(raw);
      if(format(formatted)!==formatted)failures.push(b.slug+': not idempotent');
      if(/\n[ \t]*\n[ \t]*\n/.test(formatted))failures.push(b.slug+': excessive blank lines');
    }
    return {count:copied.length,allFormatted:copied.every(s=>s===format(s)),fullMatches:copied[2]===expected[2],displayMatches:displayed===copied[0],failures};
  });
  assert.equal(copies.count,3);assert.equal(copies.allFormatted,true);assert.equal(copies.fullMatches,true);assert.equal(copies.displayMatches,true);assert.deepEqual(copies.failures,[]);
  const consistent=await page.evaluate(async()=>{
    const T=window.__test,failures=[];
    const kinds=['text','hotels','panel','cards','slider','tabs','faq','accordion','contacts','banner','grid','table','bigimage','climate','seolinks','hotelgrid','textpanel'];
    for(const kind of kinds){
      T.state.blocks=[{kind,slots:T.defaults(kind)},{kind,slots:T.defaults(kind)}];
      const t=document.createElement('template');t.innerHTML=T.pieceHtml(T.pieces()[1],1,true,null);
      const shown=t.content.querySelector('textarea').value;
      let copied;T.copyPiece(1,document.createElement('button'),{navigator:{clipboard:{writeText:s=>{copied=s;return Promise.resolve();}}}});
      if(shown!==copied)failures.push(kind+': shown/copy mismatch');
      if(kind==='text' && shown.includes('<style'))failures.push('Lead has CSS');
      T.applyCodeEdit(1,shown+'\n',false);
      T.copyPiece(1,document.createElement('button'),{navigator:{clipboard:{writeText:s=>{copied=s;return Promise.resolve();}}}});
      if(copied!==shown+'\n')failures.push(kind+': manual code/copy mismatch');
      const doc=new DOMParser().parseFromString(T.fullCode(),'text/html');
      if(doc.querySelector('.wrapper.mt-1') || shown.includes('<div class="wrapper mt-1">'))failures.push(kind+': extra wrapper in output');
    }
    const shell=new DOMParser().parseFromString(T.shellDoc(),'text/html');
    const css=shell.querySelector('style').textContent;
    const reference=await (await fetch('data/codes/b00_0.txt')).text();
    if(css.trim()!==new DOMParser().parseFromString(reference,'text/html').querySelector('style').textContent.trim())failures.push('Global CSS differs from reference');
    await loadCode({vslug:'b00_0',code:'codes/b00_0.txt'});
    const catalogCss=new DOMParser().parseFromString(document.querySelector('#code-b00_0').textContent,'text/html').querySelector('style').textContent;
    if(catalogCss.trim()!==css.trim())failures.push('Catalog and preview global CSS differ');
    return failures;
  });
  assert.deepEqual(consistent,[]);
  const templateExports=await page.evaluate(async()=>{
    const T=window.__test,defs=(await (await fetch('data/templates/templates.json')).json()).templates;
    T.importFromText('<h1>Page\nIntro.\n<h2>1. Hotel\nHotel description.','templates',true);
    const failures=[];
    for(const def of defs.filter(d=>d.steps)){
      T.state.blocks=[];T.applyTemplateSteps(def);T.refreshAll();
      const code=T.fullCode();
      if((code.match(/<style>/g)||[]).length!==1)failures.push(def.id+': expected one style element');
      if(code.includes('class="wrapper mt-1"'))failures.push(def.id+': unexpected wrapper');
      if(code.includes('<!--') || code.includes('One wrapper is one semantic group'))failures.push(def.id+': generated comment remains');
      if(def.id==='structure' && !document.querySelector('.cb-tplinfo')?.textContent.includes('Добавьте динамический отельный виджет'))failures.push('Missing CMS widget reminder');
    }
    return failures;
  });
  assert.deepEqual(templateExports,[]);
  const bannerTitles=await page.evaluate(()=>{
    const T=window.__test, title='Длинный заголовок баннера для проверки автоматического переноса строк';
    T.importFromText('<h1>'+title+'\nВступление.','banner',true);
    const banner=T.state.blocks.find(b=>b.kind==='banner');
    const render=()=>new DOMParser().parseFromString(T.renderBlockHtml(banner,''),'text/html').querySelector('.hotel-banner__title').innerHTML;
    const imported=render();
    banner.slots.title=title.replace('баннера ','баннера\r\n').replace('автоматического ','автоматического<br />');
    return {title,imported,restored:render()};
  });
  assert.equal(bannerTitles.imported,bannerTitles.title);
  assert.equal(bannerTitles.restored,bannerTitles.title);
  if(process.env.FORMATTING_SAMPLE){
    const raw=fs.readFileSync(process.env.FORMATTING_SAMPLE,'utf8');
    const sample=await page.evaluate(raw=>{
      const code=CoralAssembler.formatCode(raw),parse=s=>new DOMParser().parseFromString(s,'text/html');
      const before=parse(raw),after=parse(code);
      return {code,sections:after.querySelectorAll('section').length,same:Array.from(before.querySelectorAll('h2,p,a,img')).every((n,i)=>n.outerHTML===after.querySelectorAll('h2,p,a,img')[i]?.outerHTML)};
    },raw);
    assert.equal(sample.same,true);assert.ok(sample.sections>=10);assert.ok(!/\n[ \t]*\n[ \t]*\n/.test(sample.code));
    console.log('User formatting sample: contents retained, '+sample.sections+' sections, no excessive gaps');
  }
  const workflow=await page.evaluate(()=>{
    const T=window.__test;T.state.blocks=[];T.refreshAll();
    const d=document.querySelector('#cb-preview').contentDocument;
    const empty=d.querySelector('#cb-live-empty'),r=empty.getBoundingClientRect();
    const emptyCentered=getComputedStyle(empty).display==='flex' && Math.abs(r.height-d.defaultView.innerHeight)<2;
    const container=d.querySelector('#cb-live');const maxWidth=getComputedStyle(container).maxWidth;
    T.importFromText('<h1>Page\n<h2>Group\nParagraph one.\nParagraph two.\nParagraph three.','workflow',true);
    const si=T.getImport().tzState.result.sections.findIndex(s=>s.heading?.text==='Group');
    T.splitAddCut(si,1);T.splitSetKind(si,1,'textpanel');
    const splitCount=T.getImport().importMap[si].ids.filter(Boolean).length;
    const partSelector='.tz-mk-group[data-sec="'+si+'"][data-part="1"] [data-spacing]';
    const mode=()=>new DOMParser().parseFromString(T.fullCode(),'text/html').querySelector('section.coral.mt-24')!=null;
    const autoJoined=mode();
    function choose(selector,value){const s=document.querySelector(selector);s.value=value;s.dispatchEvent(new Event('change',{bubbles:true}));}
    const index=document.querySelector(partSelector).dataset.spacing;
    choose(partSelector,'separate');const separate=!mode();
    choose('#cb-blocks [data-spacing="'+index+'"]','tight');
    const rejoined=mode()&&document.querySelector(partSelector).value==='tight';
    T.splitSetKind(si,1,'after');const once=T.fullCode();T.splitSetKind(si,1,'textpanel');T.splitSetKind(si,1,'after');const twice=T.fullCode();
    T.splitRemoveCut(si,1);const merged=T.getImport().importMap[si].ids.filter(Boolean).length;
    const final=T.fullCode();
    return {emptyCentered,maxWidth,splitCount,autoJoined,separate,rejoined,merged,once:(once.match(/Paragraph two\./g)||[]).length,twice:(twice.match(/Paragraph two\./g)||[]).length,final,hasGlobal:final.includes('window.initCoralSliders =')};
  });
  assert.equal(workflow.emptyCentered,true);assert.equal(workflow.maxWidth,'1528px');
  assert.equal(workflow.splitCount,2);assert.equal(workflow.merged,1);
  assert.ok(workflow.autoJoined && workflow.separate && workflow.rejoined);
  assert.equal(workflow.once,1);assert.equal(workflow.twice,1);assert.equal(workflow.hasGlobal,false);
  for(const text of ['Paragraph one.','Paragraph two.','Paragraph three.'])assert.ok(workflow.final.includes(text));
  const listLayout=await page.evaluate(()=>{
    const T=window.__test, p=text=>({type:'p',text}), list=ordered=>({type:'list',ordered,items:['Пункт']});
    const block=items=>T.blockFromSection('textpanel',{heading:null,items});
    T.state.blocks=[
      block([p('Перед'),list(false),p('После')]),
      block([p('Перед'),list(true)]),
      block([list(false),p('После')]),
      block([list(true)]),
    ];
    const doc=new DOMParser().parseFromString(T.fullCode(),'text/html');
    return {
      lists:Array.from(doc.querySelectorAll('ul,ol'),n=>[n.tagName,n.style.marginTop,n.style.marginBottom]),
      panels:doc.querySelectorAll('.panel:not(:has(.panel__img)) > .panel__col > .panel__info').length
    };
  });
  assert.deepEqual(listLayout.lists,[['UL','10px','10px'],['OL','10px',''],['UL','','10px'],['OL','','']]);
  assert.equal(listLayout.panels,4);
  const thaiFile=process.env.THAI_DOCX_SAMPLE;
  if(thaiFile){
    await page.route('**/thai-sample.docx',route=>route.fulfill({path:thaiFile}));
    const thai=await page.evaluate(async ()=>{
      const T=window.__test;
      const text=T.docxToText(await (await fetch('/thai-sample.docx')).arrayBuffer());
      T.importFromText(text,'thailand',true);
      const doc=new DOMParser().parseFromString(T.fullCode(),'text/html');
      const rules=Array.from(doc.querySelectorAll('h3')).find(h=>h.textContent.trim()==='Правила посещения и ограничения');
      const panel=rules?.closest('.panel');
      const list=panel?.querySelector('ul,ol');
      return {rules:!!panel,photo:!!panel?.querySelector('.panel__img'),items:list?.children.length,
        top:list?.style.marginTop,bottom:list?.style.marginBottom,photoPanels:doc.querySelectorAll('.panel__img').length};
    });
    assert.deepEqual({...thai,photoPanels:thai.photoPanels>0},{rules:true,photo:false,items:5,top:'10px',bottom:'',photoPanels:true});
  }
  const faqFile=process.env.FAQ_DOCX_SAMPLE;
  if(faqFile) await page.route('**/faq-sample.docx',route=>route.fulfill({path:faqFile}));
  const faq=await page.evaluate(async useDocx=>{
    const T=window.__test;
    const text=useDocx ? T.docxToText(await (await fetch('/faq-sample.docx')).arrayBuffer()) :
      '<h1>Каир\n<h2>Вопросы и ответы\nДелимся нюансами.\n<h3>Когда лучше всего ехать в Каир?\nПервый абзац.\nВторой абзац.\nТретий абзац.\n<h3>Как лететь в Каир из России?\nЧетвёртый абзац.\nПятый абзац.';
    T.importFromText(text,'faq',true);
    const doc=new DOMParser().parseFromString(T.fullCode(),'text/html');
    return Array.from(doc.querySelectorAll('[itemtype="https://schema.org/FAQPage"] [itemprop="mainEntity"]')).slice(0,2).map(question=>({
      paragraphs:Array.from(question.querySelectorAll('.coral-toggle__body > p.text[itemprop="acceptedAnswer"][itemscope][itemtype="https://schema.org/Answer"] > span[itemprop="text"]'),span=>span.textContent.trim()),
      hasDoubleBreak:!!question.querySelector('.coral-toggle__body br + br')
    }));
  },Boolean(faqFile));
  assert.deepEqual(faq.map(q=>q.paragraphs.length),[3,2]);
  assert.ok(faq.every(q=>!q.hasDoubleBreak));
  if(faqFile) assert.match(faq[0].paragraphs[1],/^С декабря по февраль/);
  else assert.deepEqual(faq[0].paragraphs,['Первый абзац.','Второй абзац.','Третий абзац.']);
  if(process.env.DOCX_SAMPLE){
    const encoded=fs.readFileSync(process.env.DOCX_SAMPLE).toString('base64');
    const imported=await page.evaluate(b64=>{
      const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));const text=window.__test.docxToText(bytes.buffer);
      const data=TZParser.parse(text);window.__test.importFromText(text,'rating.docx',true);
      return {url:data.meta.url,hotels:data.sections.filter(s=>s.heading && /^\d+\./.test(s.heading.text)).length,code:window.__test.fullCode()};
    },encoded);
    assert.equal(imported.url,'rejting-otelej-side-1-liniya');assert.equal(imported.hotels,10);
    assert.ok(imported.code.includes('BIJAL')&&imported.code.includes('KAMELYA'));
    console.log('Actual DOCX: slug and 10 hotels retained');
  }
  const fields=await page.evaluate(()=>{
    const T=window.__test;T.state.blocks=['panel','cards','table','hotels'].map(kind=>({kind,slots:T.defaults(kind)}));T.refreshAll();
    function fill(i,selector,value){const input=document.querySelector('.cb-block[data-i="'+i+'"] '+selector);if(!input)throw new Error('Missing field '+selector);input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}
    fill(0,'[data-pf="btnText2"]','Вторая кнопка');fill(0,'[data-pf="btnHref2"]','https://example.com/second');fill(0,'[data-pf="location"]','Сиде');
    fill(1,'[data-cf="button"]','Стоимость');fill(1,'[data-cf="href"]','https://example.com/card');
    fill(2,'[data-f="note"]','Примечание таблицы');
    fill(3,'[data-hf="paragraphs"]','- Удобство один\n- Удобство два');
    const d=new DOMParser().parseFromString(T.fullCode(),'text/html');
    return {second:d.querySelector('.panel__buttons a.coral-button--white')?.textContent,location:d.querySelector('.panel__label-text')?.textContent,card:d.querySelector('.card__item a')?.textContent,note:d.querySelector('.turkey-hotels__note')?.textContent,list:d.querySelectorAll('.panel__info li').length};
  });
  assert.equal(fields.second,'Вторая кнопка');assert.equal(fields.location,'Сиде');assert.equal(fields.card,'Стоимость');assert.equal(fields.note,'Примечание таблицы');assert.equal(fields.list,2);
  for(const [sample,kind] of [[process.env.CHINA_DOCX_SAMPLE,'china'],[process.env.WEDDING_DOCX_SAMPLE,'wedding']]){
    if(!sample)continue;
    await page.route('**/'+kind+'-sample.docx',route=>route.fulfill({path:sample}));
    const result=await page.evaluate(async kind=>{
      const T=window.__test;
      const source=T.docxToText(await (await fetch('/'+kind+'-sample.docx')).arrayBuffer());
      T.importFromText(source,kind,true);
      const doc=new DOMParser().parseFromString(T.fullCode(),'text/html');
      return {meta:T.getImport().tzState.result.meta,h2:Array.from(doc.querySelectorAll('h2'),n=>n.textContent),
        h3:Array.from(doc.querySelectorAll('.panel__info h3'),n=>[n.textContent,n.classList.contains('title-3')])};
    },kind);
    if(kind==='china'){
      const cities=result.h2.filter(h=>/^\d+\. /.test(h));
      assert.deepEqual(cities.map(h=>+h.split('.')[0]),[1,2,3,4,5,6,7,8]);
      assert.match(cities[0],/^1\. Шанхай/);
    }else{
      assert.equal(result.meta.title,'Свадебный тур в Таиланд: куда отправиться в путешествие');
      assert.match(result.meta.description,/^Проведите медовый месяц на лучших курортах Таиланда/);
      assert.equal(result.meta.url,'main/thailand/weddingregthailand');
      for(const heading of ['Символическая церемония','Официальная регистрация','Медовый месяц'])assert.ok(result.h3.some(([name,size])=>name===heading&&size),heading);
    }
    console.log('Actual DOCX import:',kind,'ok');
  }
  const result=await page.evaluate(async()=>{
    const T=window.__test;
    const kinds=['banner','text','contacts','cards','grid','panel','textpanel','slider','table','bigimage','tabs','climate','seolinks','faq','accordion','hotelgrid','hotels'];
    const failures=[];
    for(const kind of kinds){
      const slots=T.defaults(kind);
      try{const html=T.renderBlockHtml({kind,slots},'');if(!html.includes('<section'))failures.push(kind+': no section');}
      catch(e){failures.push(kind+': '+e.stack);}
    }
    T.state.blocks=[{kind:'text',slots:{paragraphs:['Первый']}},{kind:'text',slots:{paragraphs:['Второй']},_tight:true},{kind:'text',slots:{paragraphs:['Третий']}}];
    const code=T.documentCode();
    const d=new DOMParser().parseFromString(code,'text/html');
    return {failures,sections:d.querySelectorAll('body > section.coral').length,wrappers:d.querySelectorAll('.wrapper.mt-1').length,code};
  });
  console.log(JSON.stringify({failures:result.failures,sections:result.sections,wrappers:result.wrappers,errors},null,2));
  assert.deepEqual(result.failures,[]);
  assert.equal(result.sections,3);
  assert.equal(result.wrappers,0);
  const details=await page.evaluate(()=>{
    const T=window.__test, parse=html=>new DOMParser().parseFromString(html,'text/html');
    const grid=T.blockFromSection('grid',{heading:{text:'Список',level:2},items:[{type:'list',ordered:true,items:['Один','Два']} ]});
    const cards=T.defaults('cards'); cards.cards[0]={title:'Карточка',text:'Описание',href:'https://example.com/',button:'Цена',img:cards.cards[0].img,level:3};
    const cardDoc=parse(T.renderBlockHtml({kind:'cards',slots:cards},''));
    const panel=T.defaults('panel');panel.heading='Общая тема';panel.intro='Вступление';panel.panels[0].heading='Часть';panel.panels[0].paragraphs=['До списка',{ordered:true,items:['Пункт один','Пункт два']},'После списка'];panel.panels[0].btnHref='https://example.com/';panel.panels[0].btnText='Тур';
    const panelDoc=parse(T.renderBlockHtml({kind:'panel',slots:panel},''));
    const plain=parse(CoralAssembler.renderText({heading:'Тема',paragraphs:['Абзац'],btnHref:'https://example.com/',btnText:'Кнопка'}));
    T.importFromText('<h1>Тестовая страница\nВведение.\n<h2>Раздел\nОсновной текст.\n- Первый пункт\n- Второй пункт','test.txt',true);
    const imported=parse(T.documentCode());
    return {family:grid.slots.family,button:cardDoc.querySelector('.card__item .coral-button')?.textContent,
      panelText:panelDoc.body.textContent,list:panelDoc.querySelectorAll('ol li').length,
      textOrder:plain.querySelector('section > div').textContent,
      imported:imported.body.textContent,drift:Array.from(document.querySelectorAll('.drift-warn')).map(n=>n.textContent)};
  });
  console.log('drift',details.drift);
  assert.ok(['b10','b11'].includes(details.family));
  assert.equal(details.button,'Цена');
  for(const text of ['Общая тема','Вступление','Часть','До списка','Пункт один','Пункт два','После списка','Тур'])assert.ok(details.panelText.includes(text),text);
  assert.equal(details.list,2);
  assert.ok(details.textOrder.indexOf('Абзац')<details.textOrder.indexOf('Кнопка'));
  for(const text of ['Тестовая страница','Введение.','Раздел','Основной текст.','Первый пункт','Второй пункт'])assert.ok(details.imported.includes(text),text);
  const regression=await page.evaluate(()=>{
    const T=window.__test, parse=html=>new DOMParser().parseFromString(html,'text/html');
    const ac=T.defaults('accordion');ac.title='SECTION_HEADING';ac.intro='LEAD_TEXT';
    const accordion=parse(T.renderBlockHtml({kind:'accordion',slots:ac},'')).body.textContent;
    const p=T.defaults('panel');p.panels=[{heading:'One',level:'',paragraphs:['a'],img:p.panels[0].img},{heading:'Text',paragraphs:['b'],img:''},{heading:'Two',level:'',paragraphs:['c'],img:p.panels[0].img}];
    const doc=parse(T.renderBlockHtml({kind:'panel',slots:p},''));
    T.state.blocks=[{kind:'cards',slots:T.defaults('cards')},{kind:'cards',slots:T.defaults('cards')}];
    const css=T.pieces([1])[0].code;
    const slider=T.defaults('slider');slider.title='';slider.intro='Введение слайдера';
    const sliderDoc=parse(T.renderBlockHtml({kind:'slider',slots:slider},''));
    if(sliderDoc.querySelector('.slider__frame > p.text'))throw new Error('Slider intro belongs outside its frame');
    if(!sliderDoc.querySelector('section > p.text'))throw new Error('Slider intro was lost');
    const saved=JSON.stringify({blocks:[{kind:'text',slots:{paragraphs:['SAVED_TEXT']}}]});
    localStorage.setItem('coral-builder-v1',saved);localStorage.removeItem('coral-builder-v1-before-reference-2026-11-17');
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){if(k.includes('before-reference'))throw new DOMException('full','QuotaExceededError');return original.call(this,k,v);};
    T.restoreSaved();Storage.prototype.setItem=original;
    const restored=T.state.blocks[0].slots.paragraphs[0];
    const xml='<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>&lt;h1&gt;Документ</w:t></w:r></w:p><w:p><w:r><w:t>Текст DOCX</w:t></w:r></w:p></w:body></w:document>';
    const zip=fflate.zipSync({'word/document.xml':fflate.strToU8(xml)});
    return {accordion,classes:Array.from(doc.querySelectorAll('.panel')).map(n=>n.className),tags:Array.from(doc.querySelectorAll('.panel__info > p')).map(n=>n.textContent),css:css.includes('.card__item'),restored,docx:T.docxToText(zip.buffer)};
  });
  assert.ok(regression.accordion.includes('SECTION_HEADING')&&regression.accordion.includes('LEAD_TEXT'));
  assert.deepEqual(regression.classes,['panel','panel','panel panel--reverse']);
  assert.ok(regression.tags.includes('One')&&regression.tags.includes('Two'));
  assert.equal(regression.css,true);
  assert.equal(regression.restored,'SAVED_TEXT');
  assert.ok(regression.docx.includes('Текст DOCX'));
  const output=await browser.newPage();
  const cityFile=process.env.CITY_DOCX_SAMPLE;
  if(cityFile) await page.route('**/city-sample.docx',route=>route.fulfill({path:cityFile}));
  const cities=await page.evaluate(async useDocx=>{
    const T=window.__test;
    const heading='Города КМВ: что посмотреть и зачем ехать';
    const text=useDocx ? T.docxToText(await (await fetch('/city-sample.docx')).arrayBuffer()) :
      '<h1>КМВ\n<h2>'+heading+'\n<h3>Минеральные Воды\nПервый абзац.\nВторой абзац.\n<h3>Кисловодск\n'+('Длинный абзац. '.repeat(80))+'\n<h3>Пятигорск\nПервый абзац.\nВторой абзац.';
    T.importFromText(text,'cities',true);
    const si=T.getImport().tzState.result.sections.findIndex(s=>s.heading?.text.includes(heading));
    T.splitSetKind(si,0,'cards');
    const id=T.getImport().importMap[si].ids[0];
    T.state.blocks=[T.state.blocks.find(b=>b._id===id)];
    return T.documentCode();
  },Boolean(cityFile));
  for(const width of [1440,390]){
    await output.setViewportSize({width,height:900});
    await output.setContent(cities,{waitUntil:'domcontentloaded'});
    const cards=await output.locator('.card__info').evaluateAll(infos=>infos.map(info=>{
      const p=Array.from(info.querySelectorAll('p.text'));
      return {count:p.length,gaps:p.slice(1).map((n,i)=>{
        const text=document.createRange();text.selectNodeContents(p[i]);
        return n.getBoundingClientRect().top-text.getBoundingClientRect().bottom;
      })};
    }));
    assert.deepEqual(cards.map(c=>c.count),cityFile?[2,3,2,2,2]:[2,1,2]);
    assert.ok(cards.every(c=>c.gaps.every(gap=>gap>=8&&gap<=16)),`Visible card paragraph gaps at ${width}px: ${JSON.stringify(cards)}`);
  }
  for(const width of [1440,390]){
    await output.setViewportSize({width,height:900});
    await output.setContent('<html><body><div id="__next"><div>'+result.code+'</div></div></body></html>');
    const spacing=await output.evaluate(()=>{
      const sections=Array.from(document.querySelectorAll('section.coral')).map(section=>section.firstElementChild.getBoundingClientRect());
      return {gaps:sections.slice(1).map((rect,index)=>rect.top-sections[index].bottom),overflow:document.documentElement.scrollWidth>innerWidth};
    });
    assert.deepEqual(spacing.gaps,width===390?[24,60]:[24,80]);
    assert.equal(spacing.overflow,false);
  }
  const interactive=await page.evaluate(()=>{
    const T=window.__test;
    const make=kind=>({kind,slots:T.defaults(kind)});
    T.state.blocks=[make('tabs'),make('tabs'),make('faq'),make('accordion'),make('slider')];
    T.state.blocks[4].slots.slides=Array.from({length:8},(_,i)=>({title:'Слайд '+i,text:'Текст',img:'https://b2ccdn.coral.ru/content/landing-pages/5-stars-turkey/img_1.webp'}));
    T.refreshAll();return T.documentCode();
  });
  await output.goto('about:blank');
  await output.setViewportSize({width:1440,height:1000});
  await output.setContent('<html><body><div id="__next"><div>'+interactive+'</div></div></body></html>');
  await output.locator('.tabs').first().locator('button').nth(1).click();
  assert.equal(await output.locator('.tabs').first().locator('button').nth(1).getAttribute('aria-pressed'),'true');
  assert.equal(await output.locator('.tabs').nth(1).locator('button').first().getAttribute('aria-pressed'),'true');
  await output.locator('details summary').first().click();
  assert.equal(await output.locator('details').first().getAttribute('open'),'');
  await output.waitForFunction(()=>document.querySelector('.js-coral-slider')?.swiper, {timeout:20000});
  await page.locator('[data-mode="builder"]').first().click();
  const iframe=page.frameLocator('#cb-preview');
  await iframe.locator('.tabs').first().locator('button').nth(2).click();
  assert.equal(await iframe.locator('.tabs').first().locator('button').nth(2).getAttribute('aria-pressed'),'true');
  assert.deepEqual(errors,[]);
  const sample=await page.evaluate(()=>{
    const T=window.__test,p=T.defaults('panel'),c=T.defaults('cards'),f=T.defaults('faq');
    p.heading='Отдых в Стамбуле';p.intro='Город на двух континентах.';p.panels[0].heading='Город на двух континентах';p.panels[0].paragraphs=['Прогулки по историческим районам, морские виды и уютные кафе.'];p.panels[0].btnText='Выбрать тур';p.panels[0].btnHref='https://www.coral.ru/';
    c.cards.forEach((x,i)=>{x.title='Маршрут '+(i+1);x.text='Места для знакомства с городом';});
    f.items=[{q:'Когда отправиться в путешествие?',a:'Выберите удобные даты и подходящий маршрут.'}];
    T.state.blocks=[{kind:'panel',slots:p},{kind:'cards',slots:c,_tight:true},{kind:'faq',slots:f}];T.refreshAll();return T.documentCode();
  });
  for(const width of [1280,390]){
    await output.goto('about:blank');await output.setViewportSize({width,height:900});
    await output.setContent('<html><head><style>body{margin:0;font-family:Arial;background:#f5f5f8}</style></head><body><div id="__next"><div>'+sample+'</div></div></body></html>');
    assert.equal(await output.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    const introGaps=await output.locator('section.coral').first().evaluate(section=>{
      const [title,intro,panel]=section.firstElementChild.children;
      return [intro.getBoundingClientRect().top-title.getBoundingClientRect().bottom,panel.getBoundingClientRect().top-intro.getBoundingClientRect().bottom];
    });
    assert.deepEqual(introGaps,[24,24]);
    await output.screenshot({path:path.join(__dirname,'../docs/builder-'+width+'.png'),fullPage:true});
  }
  const preview=await page.evaluate(()=>({shell:window.__test.shellDoc(),html:window.__test.assemble(window.__test.pieces(),true)}));
  await output.goto('about:blank');await output.setViewportSize({width:1920,height:1000});await output.setContent(preview.shell);
  await output.screenshot({path:path.join(__dirname,'../docs/preview-empty.png')});
  await output.evaluate(html=>{document.querySelector('#cb-live').innerHTML=html;document.querySelector('#cb-live-empty').style.display='none';},preview.html);
  assert.equal(await output.locator('#cb-live').evaluate(n=>n.getBoundingClientRect().width),1528);
  await output.screenshot({path:path.join(__dirname,'../docs/preview-wide.png'),fullPage:true});
  await page.evaluate(()=>window.addEventListener('pagehide',()=>{
    localStorage.removeItem('coral-builder-pages-v1');
    localStorage.setItem('coral-builder-v1',JSON.stringify({blocks:[{kind:'text',slots:{paragraphs:['Старый черновик']}}]}));
  },{once:true}));
  await page.reload();
  await page.waitForFunction(()=>window.__test?.fullCode().includes('Старый черновик'));
  assert.equal(await page.locator('#page-tab-list .page-tab').count(),1);
  await page.evaluate(()=>{document.body.style.minHeight='250vh';window.scrollTo(0,600);});
  await page.waitForFunction(()=>window.scrollY>100);
  assert.equal((await page.locator('#page-tabs').boundingBox()).y,0);
  await page.locator('#page-new').click();
  assert.equal(await page.locator('body').evaluate(n=>n.className.includes('mode-import')||n.className.includes('mode-builder')),false);
  assert.ok(await page.evaluate(()=>window.scrollY>100));
  await page.evaluate(()=>{document.body.style.minHeight='';window.scrollTo(0,0);});
  await page.waitForFunction(()=>!document.body.classList.contains('scrolled'));
  for(const mode of ['builder','import']){
    await page.locator('.topbar-center [data-mode="'+mode+'"]').click();
    await page.evaluate(async ()=>{
      document.querySelector('#canvas').style.minHeight='250vh';
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      window.scrollTo({top:600,behavior:'instant'});
    });
    await page.waitForFunction(()=>document.body.classList.contains('scrolled'));
    const positions=await page.evaluate(()=>{
      const bar=document.querySelector('#page-tabs').getBoundingClientRect();
      const controls=Array.from(document.querySelectorAll('#cb-side .cb-tabs button'),n=>n.getBoundingClientRect().top);
      return {bar:bar.bottom,controls};
    });
    assert.ok(positions.controls.length>=3&&positions.controls.every(top=>top>=positions.bar),mode+': '+JSON.stringify(positions));
    await page.evaluate(()=>{document.querySelector('#canvas').style.minHeight='';window.scrollTo({top:0,behavior:'instant'});});
    await page.waitForFunction(()=>!document.body.classList.contains('scrolled'));
  }
  await page.locator('.topbar-center [data-mode="import"]').click();
  await page.locator('#tz-text').fill('<h1>Вторая страница\n<h2>Раздел\nЕё текст.');
  await page.locator('#tz-parse').click();
  assert.match(await page.locator('#page-tab-list [aria-current="page"]').textContent(),/Вторая страница/);
  await page.locator('[data-page-switch="0"]').click();
  assert.equal(await page.locator('#tz-text').inputValue(),'');
  assert.match(await page.evaluate(()=>window.__test.fullCode()),/Старый черновик/);
  await page.locator('[data-page-switch="1"]').click();
  await page.reload();
  await page.waitForFunction(()=>window.__test?.fullCode().includes('Её текст.'));
  assert.equal(await page.locator('#page-tab-list .page-tab').count(),2);
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.waitForFunction(()=>!document.body.classList.contains('scrolled'));
  await page.locator('.topbar-center [data-mode="import"]').click();
  assert.match(await page.locator('#tz-text').inputValue(),/Вторая страница/);
  page.once('dialog',d=>d.dismiss());
  await page.locator('[data-page-close="0"]').click();
  assert.equal(await page.locator('#page-tab-list .page-tab').count(),2);
  page.once('dialog',d=>d.accept());
  await page.locator('[data-page-close="0"]').click();
  assert.equal(await page.locator('#page-tab-list .page-tab').count(),1);
  await page.locator('#page-new').click();
  const zip=await page.evaluate(()=>Array.from(fflate.zipSync({'word/document.xml':fflate.strToU8(
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>&lt;h1&gt;Страница из Google Docs</w:t></w:r></w:p></w:body></w:document>')})));
  await page.route('**/api/google-docs',route=>{
    assert.deepEqual(route.request().postDataJSON(),{id:'sample-doc',tab:'t.current',resourcekey:null});
    return route.fulfill({body:Buffer.from(zip)});
  });
  await page.locator('#tz-text').fill('https://docs.google.com/document/d/sample-doc/edit?tab=t.current');
  await page.locator('#tz-parse').click();
  await page.waitForFunction(()=>window.__test.fullCode().includes('Страница из Google Docs'));
  await browser.close();
  console.log('builder browser: ok');
})().catch(e=>{console.error(e);process.exit(1);});

