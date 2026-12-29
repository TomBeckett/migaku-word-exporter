'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Expose only the actual userscript's helper functions to this synthetic DOM.
// No Migaku account, network requests, packages or real word lists are used.
const source = fs.readFileSync(path.join(__dirname, 'migaku-word-exporter.user.js'), 'utf8');
const marker = "    const host = document.createElement('div');";
assert.ok(source.includes(marker));
const sandbox = {
  document:{scrollingElement:null,querySelectorAll:()=>[]},
  getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1'}),
  setTimeout:fn=>queueMicrotask(fn),
  innerHeight:600,
  console
};
vm.createContext(sandbox);
vm.runInContext(source.replace(marker,
  '    globalThis.testApi={wordFromRow,textWord,findScroller,collectWords,sortWords,validLanguage,localDate,knownFilterState,knownFilterStillValid,parseDisplayedCount,knownWordCount,additionalFiltersDetected,suggestedExpectedCount,nextExpectedValue,languageCodeFromLabel,detectedMigakuLanguage,nextLanguageValue,languageSelectionStillValid,automaticExportInputs,automaticInputsStillValid,automaticDownloadAllowed}; return;\n'+marker),sandbox);
const api=sandbox.testApi;
const values=x=>Array.from(x);

// A redacted fixture for the relevant Word Browser DOM structure. The
// inputs use generic aria-label IDs; their live checked properties may
// differ from attributes in the serialized HTML.
function learningStatusFixture(selected = [], {omit = [], duplicate = [], indeterminate = []} = {}) {
  const ids = ['UNKNOWN', 'LEARNING', 'KNOWN', 'IGNORED', 'TRACKED', 'UNTRACKED', 'HAS_CARD', 'MISSING_CARD'];
  const controls = ids.filter(id => !omit.includes(id)).map(id => ({
    id, type:'checkbox', checked:selected.includes(id), indeterminate:indeterminate.includes(id),
    getAttribute:name=>name==='aria-label'?'ID:UiMultiSelect.checkbox.'+(ids.indexOf(id)+1)
      :name==='checked'?null:null
  }));
  for (const id of duplicate) controls.push({...controls.find(item=>item.id===id)});
  const filter = {querySelectorAll:selector => {
    const match = /^input\[type="checkbox"\]\[id="([A-Z_]+)"\]$/.exec(selector);
    assert.ok(match, 'query is scoped to a specific learning-status input');
    return controls.filter(item=>item.id===match[1]);
  }};
  return {controls, root:{querySelectorAll:selector => {
    assert.equal(selector,'.WordBrowserSortFilters');
    return [filter];
  }}};
}

// The actual Known Words summary has two headings, one numeric and one
// descriptive. The fixture deliberately avoids the user's vocabulary/count.
function knownSummaryFixture(groups) {
  return {querySelectorAll:selector=>{
    assert.equal(selector,'.WordBrowserSummary__countContainer.--known');
    return groups.map(group=>({querySelectorAll:query=>{
      assert.equal(query,'h3');
      return group.map(textContent=>({textContent}));
    }}));
  }};
}

// The actual Word Browser summary's language flag exposes the label through
// the UiSvg title attribute and an SVG title child.
function languageFlagFixture(groups) {
  return {querySelectorAll:selector=>{
    assert.equal(selector,'.WordBrowserSummary__flag');
    return groups.map(({attributeTitles=[],svgTitles=[]})=>({
      querySelectorAll:query=>{
        if (query==='.UiSvg[title]') return attributeTitles.map(label=>({
          getAttribute:key=>{assert.equal(key,'title');return label;}
        }));
        assert.equal(query,'svg title');
        return svgTitles.map(textContent=>({textContent}));
      }
    }));
  }};
}

function virtualList(words,{position=240,viewportHeight=600,lazyMore=[]}={}){
  const all=[...words]; let top=0, loadedMore=false;
  const scroller={
    clientHeight:viewportHeight,isConnected:true,
    get scrollHeight(){return Math.max(viewportHeight,all.length*20);},
    get scrollTop(){return top;},
    set scrollTop(v){
      top=Math.max(0,Math.min(v,this.scrollHeight-this.clientHeight));
      if(!loadedMore&&lazyMore.length&&top+viewportHeight>=this.scrollHeight-1){
        all.push(...lazyMore);loadedMore=true;
      }
    },
    getBoundingClientRect(){return {top:0,bottom:viewportHeight};}
  };
  scroller.scrollTop=position;
  const row=(word,i,hidden=false)=>({
    isConnected:true,innerText:word,getAttribute:k=>hidden&&k==='aria-hidden'?'true':null,
    matches:()=>false,querySelector:()=>null,
    getBoundingClientRect:()=>({top:i*20-top,bottom:i*20-top+20,height:20,width:200})
  });
  const wrapper={
    isConnected:true,
    // Model the virtual list's current viewport plus a recycled, inactive row.
    querySelectorAll:()=>all.map((word,i)=>row(word,i)).filter(r=>{const b=r.getBoundingClientRect();return b.bottom>0&&b.top<viewportHeight;})
      .concat(row('隠れた行',-100,true))
  };
  return {scroller,wrapper,initial:scroller.scrollTop};
}
// Combine the three redacted Word Browser fixtures into one root, as the
// actual page presents them together. No user vocabulary is included.
function detectedPageFixture({language='Japanese', count='60', selected=['KNOWN'], omit=[]} = {}) {
  const filters = learningStatusFixture(selected,{omit});
  const summary = knownSummaryFixture(count===null ? [] : [[count,'Known Words']]);
  const flag = languageFlagFixture(language===null ? [] : [{attributeTitles:[language],svgTitles:[language]}]);
  return {querySelectorAll:selector=>{
    if (selector==='.WordBrowserSortFilters') return filters.root.querySelectorAll(selector);
    if (selector==='.WordBrowserSummary__countContainer.--known') return summary.querySelectorAll(selector);
    if (selector==='.WordBrowserSummary__flag') return flag.querySelectorAll(selector);
    throw Error('Unexpected selector: '+selector);
  }};
}

// Exercise actual launcher, scan, preview and download callbacks with a
// small DOM model. Anchor clicks recording a Blob download are intentionally
// simulated: browsers' real download permissions still need a live test.
function userscriptFixture({words=Array.from({length:60},(_,i)=>'単語'+(i+1)), count='60', language='Japanese',
    selected=['KNOWN'], omit=[], noList=false, failDownload=false} = {}) {
  let page=detectedPageFixture({count,language,selected,omit});
  const list=virtualList(words,{position:0});
  const fields=new Map(), created=[], downloads=[];
  let shadow=null;
  list.wrapper.parentElement=list.scroller;
  list.wrapper.querySelector=()=>({getBoundingClientRect:()=>({height:20,width:200})});
  list.wrapper.getBoundingClientRect=()=>({width:200,height:600});
  const makeElement=tag=>{
    const el={tag, style:{}, attributes:{}, hidden:false, isConnected:false, disabled:false,
      value:'', checked:false, textContent:'', className:'',
      setAttribute(key,value){this.attributes[key]=value;},
      append(...children){for(const child of children) child.isConnected=true;},
      remove(){this.isConnected=false;},
      focus(){},
      addEventListener(type,handler){this['on'+type]=handler;},
      click(){if(tag==='a'){if(failDownload) throw Error('Download blocked');downloads.push({filename:this.download,href:this.href});}},
      attachShadow(){shadow={append(){},getElementById:id=>fields.get(id)};return shadow;}
    };
    Object.defineProperty(el,'innerHTML',{set(html){
      for(const match of html.matchAll(/<([a-z]+)[^>]*\bid="([^"]+)"[^>]*>/gi)){
        const field=makeElement(match[1]);
        field.hidden=/\bhidden\b/.test(match[0]);
        fields.set(match[2],field);
      }
    }});
    created.push(el);return el;
  };
  const body=makeElement('body');
  const model={
    document:{body, scrollingElement:null,
      createElement:makeElement,
      querySelectorAll(selector){
        if(selector==='.vue-recycle-scroller__item-wrapper') return noList?[]:[list.wrapper];
        return page.querySelectorAll(selector);
      },
      contains:el=>el===list.wrapper || el.isConnected
    },
    location:{pathname:'/word-browser',href:'https://study.migaku.com/word-browser'},
    getComputedStyle:el=>({overflowY:el===list.scroller?'auto':'visible',display:'block',visibility:'visible',opacity:'1'}),
    setTimeout:fn=>{queueMicrotask(fn);return 1;},clearTimeout(){},setInterval(){},innerHeight:600,
    Blob,URL:{createObjectURL:()=> 'blob:synthetic-export',revokeObjectURL(){}},console
  };
  vm.createContext(model);vm.runInContext(source,model);
  return {launcher:created.find(e=>e.tag==='button' && e.className==='primary launcher'),
    panel:created.find(e=>e.tag==='section' && e.className==='panel'),themeCss:created.find(e=>e.tag==='style').textContent,fields,downloads,
    setPage:updates=>{page=detectedPageFixture({count,language,selected,omit,...updates});}};
}

async function scan(words,expected,options={}){
  const f=virtualList(words,options);
  let max=0;
  const result=await api.collectWords({
    wrapper:f.wrapper,scroller:f.scroller,
    language:options.language||'ja',expected,
    cancelled:()=>options.cancelAt!==undefined&&max>=options.cancelAt,
    stillValid:()=>true,progress:n=>{max=Math.max(max,n);}
  });
  assert.equal(f.scroller.scrollTop,f.initial,'scroll position restored');
  return result;
}
(async()=>{
  assert.equal(api.textWord('Known\n食べる\nMeaning: eat','ja'),'食べる');
  assert.equal(api.textWord('Known\ncomer\nDefinition','es'),'comer');
  assert.equal(api.textWord('Known\n안녕하세요\nDefinition','ko'),'안녕하세요');
  assert.equal(api.textWord('Unknown\nhello','ja'),'');
  assert.equal(api.validLanguage('zh-Hans'),true);
  assert.equal(api.validLanguage('ja/secret'),false);
  const explicit={matches:()=>true,getAttribute:k=>k==='data-word'?'gato':null,innerText:'wrong'};
  assert.equal(api.wordFromRow(explicit,'es'),'gato');
  console.log('PASS: Japanese, experimental language-neutral extraction, semantic headword and language validation');

  const known = learningStatusFixture(['KNOWN']);
  assert.equal(known.controls.find(item=>item.id==='KNOWN').getAttribute('checked'),null);
  assert.equal(api.knownFilterState(known.root),true);
  console.log('PASS: Known-only detected from live checked property despite generic aria label and absent checked attribute');

  for (const selected of [[],['UNKNOWN'],['KNOWN','UNKNOWN'],['KNOWN','LEARNING'],['KNOWN','IGNORED']]) {
    assert.equal(api.knownFilterState(learningStatusFixture(selected).root),false);
  }
  console.log('PASS: no Known or mixed learning-status selections rejected');

  assert.equal(api.knownFilterState({querySelectorAll:()=>[]}),null);
  assert.equal(api.knownFilterState(learningStatusFixture(['KNOWN'],{omit:['IGNORED']}).root),null);
  assert.equal(api.knownFilterState(learningStatusFixture(['KNOWN'],{duplicate:['KNOWN']}).root),null);
  assert.equal(api.knownFilterState(learningStatusFixture(['KNOWN'],{indeterminate:['KNOWN']}).root),null);
  console.log('PASS: unavailable, incomplete, ambiguous or indeterminate controls require manual confirmation instead of a false match');

  const startState = api.knownFilterState(known.root);
  known.controls.find(item=>item.id==='LEARNING').checked = true;
  assert.equal(api.knownFilterStillValid(startState,api.knownFilterState(known.root)),false);
  assert.equal(api.knownFilterStillValid(true,null),false);
  assert.equal(api.knownFilterStillValid(true,true),true);
  assert.equal(api.knownFilterStillValid(null,false),false);
  assert.equal(api.knownFilterStillValid(null,null),true);
  assert.equal(api.knownFilterStillValid(null,true),true);
  console.log('PASS: filter-state changes invalidate the scan; manual fallback remains available');

  for (const [value, expected] of [
    ['0',0],['42',42],['1,234',1234],['1.234',1234],['1 234',1234],['1\u00a0234',1234],
    ['1\u202f234',1234],["1'234",1234],['1’234',1234],['1,000,000',1000000]
  ]) assert.equal(api.parseDisplayedCount(value),expected);
  for (const value of ['', 'Known Words', '1.5', '1,23', '-1', '1,234.567', '1,000,001', '1k', '42 words'])
    assert.equal(api.parseDisplayedCount(value),null);
  console.log('PASS: plain and consistently grouped localized word counts parsed; malformed, truncated and out-of-range values rejected');

  assert.equal(api.knownWordCount(knownSummaryFixture([['1,234','Known Words']])),1234);
  assert.equal(api.knownWordCount(knownSummaryFixture([['0','Known Words']])),0);
  assert.equal(api.knownWordCount(knownSummaryFixture([['Known Words','1 234']])),1234);
  for (const groups of [[],[['—','Known Words']],[['12','34']],[['12','Known Words'],['34','Known Words']]])
    assert.equal(api.knownWordCount(knownSummaryFixture(groups)),null);
  console.log('PASS: exactly one numeric heading in exactly one Known Words summary required; missing and ambiguous summaries ignored');

  assert.equal(api.additionalFiltersDetected(learningStatusFixture(['KNOWN']).root),false);
  for (const status of ['TRACKED','UNTRACKED','HAS_CARD','MISSING_CARD'])
    assert.equal(api.additionalFiltersDetected(learningStatusFixture(['KNOWN',status]).root),true);
  assert.equal(api.additionalFiltersDetected(learningStatusFixture(['KNOWN'],{omit:['HAS_CARD']}).root),null);
  assert.equal(api.additionalFiltersDetected(learningStatusFixture(['KNOWN','TRACKED'],{omit:['HAS_CARD']}).root),true);
  assert.equal(api.suggestedExpectedCount(1234,true),null);
  assert.equal(api.suggestedExpectedCount(1234,false),1234);
  assert.equal(api.suggestedExpectedCount(1234,null),1234);
  assert.equal(api.suggestedExpectedCount(null,false),null);
  console.log('PASS: recognised additional filters suppress automatic totals; absent/uncertain markup falls back to editable guidance');

  assert.equal(api.nextExpectedValue('',false,1234),'1234');
  assert.equal(api.nextExpectedValue('1234',false,1250),'1250');
  assert.equal(api.nextExpectedValue('1234',false,null),'');
  assert.equal(api.nextExpectedValue('1234',false,0),'0');
  assert.equal(api.nextExpectedValue('77',true,1234),'77');
  assert.equal(api.nextExpectedValue('',true,1234),'');
  assert.equal(api.nextExpectedValue('77',true,null),'77');
  assert.equal(api.nextExpectedValue('77',false,1234),'1234');
  console.log('PASS: automatic count updates, manual edits and deliberate blank values preserved, reset restores current Migaku count');

  for (const [label,code] of [
    ['Japanese','ja'],[' 日本語 ','ja'],['한국어','ko'],['Chinese','zh'],['Mandarin   Chinese','zh'],
    ['Chinese (Simplified)','zh-Hans'],['繁體中文','zh-Hant'],['Cantonese','yue'],['Español','es'],
    ['English','en'],['Deutsch','de'],['Vietnamese','vi'],['Brazilian Portuguese','pt-BR'],
    ['pt-pt','pt-PT'],['Thai','th']
  ]) assert.equal(api.languageCodeFromLabel(label),code);
  for (const label of ['Japan','flag','not a language','abc','',null]) assert.equal(api.languageCodeFromLabel(label),null);
  console.log('PASS: recognised language labels and codes map accurately, while arbitrary labels are not guessed');

  assert.equal(api.detectedMigakuLanguage(languageFlagFixture([{attributeTitles:['Japanese'],svgTitles:['Japanese']}])),'ja');
  assert.equal(api.detectedMigakuLanguage(languageFlagFixture([{attributeTitles:['Japanese'],svgTitles:['日本語']}])),'ja');
  assert.equal(api.detectedMigakuLanguage(languageFlagFixture([{attributeTitles:['Korean']}])),'ko');
  assert.equal(api.detectedMigakuLanguage(languageFlagFixture([{svgTitles:['French']}])),'fr');
  for (const groups of [[],[{}],[{attributeTitles:['Made-up Language']}],
    [{attributeTitles:['Japanese'],svgTitles:['Korean']}],
    [{attributeTitles:['Japanese']},{svgTitles:['Japanese']}],
    [{attributeTitles:['Japanese'],svgTitles:['Unrecognised label']}]
  ]) assert.equal(api.detectedMigakuLanguage(languageFlagFixture(groups)),null);
  console.log('PASS: language detected from the actual flag structure, with missing, conflicting, duplicate and unrecognised flags rejected');

  assert.equal(api.nextLanguageValue('',false,'ja'),'ja');
  assert.equal(api.nextLanguageValue('ja',false,'ko'),'ko');
  assert.equal(api.nextLanguageValue('ja',false,null),'');
  assert.equal(api.nextLanguageValue('ja',true,'ko'),'ja');
  assert.equal(api.nextLanguageValue('',true,'ja'),'');
  assert.equal(api.nextLanguageValue('ja',true,null),'ja');
  assert.equal(api.nextLanguageValue('ja',false,'ko'),'ko');
  console.log('PASS: automatic language updates, manual edit and reset behaviour');

  assert.equal(api.languageSelectionStillValid('ja','ja'),true);
  assert.equal(api.languageSelectionStillValid('ja','ko'),false);
  assert.equal(api.languageSelectionStillValid('ja',null),false);
  assert.equal(api.languageSelectionStillValid(null,null),true);
  console.log('PASS: detected language changes or disappears during a scan, which invalidates it; manual fallback preserved');

  const auto = api.automaticExportInputs(detectedPageFixture());
  assert.equal(auto.language,'ja');
  assert.equal(auto.expected,60);
  assert.equal(auto.initialKnown,true);
  assert.equal(api.automaticExportInputs(detectedPageFixture(),true),null);
  for(const options of [{language:null},{language:'Unrecognised'},{count:null},{count:'0'},
                       {selected:[]},{selected:['KNOWN','LEARNING']},
                       {selected:['KNOWN','TRACKED']},{omit:['HAS_CARD']}])
    assert.equal(api.automaticExportInputs(detectedPageFixture(options)),null);
  assert.equal(api.automaticInputsStillValid(auto,api.automaticExportInputs(detectedPageFixture())),true);
  assert.equal(api.automaticInputsStillValid(auto,api.automaticExportInputs(detectedPageFixture({count:'61'}))),false);
  assert.equal(api.automaticInputsStillValid(auto,api.automaticExportInputs(detectedPageFixture({language:'Korean'}))),false);
  assert.equal(api.automaticInputsStillValid(auto,null),false);
  console.log('PASS: one-click requires every detected input, a positive count, no extra or unknown filters and no manual override; changes invalidate it');

  const completed = {cancelled:false,verified:true,reason:'Reached the bottom of the list',words:['a','b']};
  assert.equal(api.automaticDownloadAllowed(completed,2),true);
  for(const result of [null,{...completed,verified:false},{...completed,cancelled:true},
                       {...completed,reason:'Scrolling stopped before the bottom'},{...completed,words:[]}])
    assert.equal(api.automaticDownloadAllowed(result,2),false);
  assert.equal(api.automaticDownloadAllowed(completed,3),false);
  console.log('PASS: only complete, count-matched, non-cancelled scans can auto-download');

  const theme = userscriptFixture().themeCss;
  for (const token of ['--background-elevation-2','--background-tinted','--primary-text','--secondary-text','--accent-2','--accent-3','--accent-5','--shadow-elevation-2']) {
    assert.ok(theme.includes('var('+token+','), 'inherits '+token+' with a fallback');
  }
  assert.match(theme,/\.panel\s*\{[^}]*background:var\(--mwe-surface\);color:var\(--mwe-text\)/);
  assert.match(theme,/input\[type=text\],input\[type=number\]\s*\{[^}]*background:var\(--mwe-field\)/);
  assert.match(theme,/\.secondary\s*\{[^}]*background:var\(--mwe-secondary\);color:var\(--mwe-text\)/);
  assert.match(theme,/pre\s*\{[^}]*background:var\(--mwe-field\);color:var\(--mwe-text\)/);
  assert.match(theme,/\.check input:checked\s*\{[^}]*background:var\(--mwe-accent\)/);
  assert.match(theme,/\.warning\s*\{color:var\(--mwe-warning\)/);
  assert.match(theme,/\.good\s*\{color:var\(--mwe-positive\)/);
  console.log('PASS: actual exporter stylesheet binds panel, form controls, preview, status and buttons to Migaku theme tokens');

  const direct = userscriptFixture();
  await direct.launcher.onclick({shiftKey:false});
  assert.equal(direct.panel.hidden,true);
  assert.equal(direct.downloads.length,1);
  assert.match(direct.downloads[0].filename,/^migaku-known-ja-\d{4}-\d{2}-\d{2}\.txt$/);
  console.log('PASS: actual launcher runs the scan and requests a verified download without opening the dialog');

  const mismatch = userscriptFixture({count:'61'});
  await mismatch.launcher.onclick({shiftKey:false});
  assert.equal(mismatch.panel.hidden,false);
  assert.equal(mismatch.downloads.length,0);
  assert.equal(mismatch.fields.get('download').textContent,'Download unverified list');
  mismatch.fields.get('download').onclick();
  assert.equal(mismatch.downloads.length,1);
  assert.match(mismatch.downloads[0].filename,/-unverified\.txt$/);
  console.log('PASS: mismatched scan opens review dialog, never auto-downloads, manual unverified download remains available');

  const blocked = userscriptFixture({failDownload:true});
  await blocked.launcher.onclick({shiftKey:false});
  assert.equal(blocked.panel.hidden,false);
  assert.equal(blocked.downloads.length,0);
  assert.equal(blocked.fields.get('download').hidden,false);
  assert.match(blocked.fields.get('status').textContent,/Automatic download could not start/);
  console.log('PASS: failed download preserves the matched result in the review dialog for retry');

  const missing = userscriptFixture({count:null});
  await missing.launcher.onclick({shiftKey:false});
  assert.equal(missing.panel.hidden,false);
  assert.equal(missing.downloads.length,0);
  const shift = userscriptFixture();
  await shift.launcher.onclick({shiftKey:true});
  assert.equal(shift.panel.hidden,false);
  assert.equal(shift.downloads.length,0);
  const noList = userscriptFixture({noList:true});
  await noList.launcher.onclick({shiftKey:false});
  assert.equal(noList.panel.hidden,false);
  assert.equal(noList.downloads.length,0);
  assert.match(noList.fields.get('status').textContent,/Word list not found/);
  console.log('PASS: missing inputs, explicit Shift-click and unavailable list open the correction dialog without a download');

  const cancelDirect = userscriptFixture();
  const inProgress=cancelDirect.launcher.onclick({shiftKey:false});
  cancelDirect.launcher.onclick({shiftKey:false});
  await inProgress;
  assert.equal(cancelDirect.panel.hidden,true);
  assert.equal(cancelDirect.downloads.length,0);
  console.log('PASS: second click cancels direct scan without downloading or opening the dialog');

  const changed = userscriptFixture();
  const pendingChange = changed.launcher.onclick({shiftKey:false});
  changed.setPage({count:'61'});
  await pendingChange;
  assert.equal(changed.panel.hidden,false);
  assert.equal(changed.downloads.length,0);
  assert.match(changed.fields.get('status').textContent,/page or word list changed/);
  console.log('PASS: a changed live count during the direct scan cancels automatic download and opens correction');

  const manual = userscriptFixture({count:null});
  await manual.launcher.onclick({shiftKey:false});
  const countField=manual.fields.get('expected');
  countField.value='60'; countField.oninput();
  manual.fields.get('confirmed').checked=true;
  await manual.fields.get('start').onclick();
  assert.equal(manual.panel.hidden,false);
  assert.equal(manual.downloads.length,0);
  assert.equal(manual.fields.get('download').textContent,'Download text file');
  manual.fields.get('download').onclick();
  assert.equal(manual.downloads.length,1);
  console.log('PASS: manual correction, confirmation, matched preview and explicit download remain functional');


  const words=Array.from({length:120},(_,i)=>'単語'+String(i+1));
  const verified=await scan(words,120);
  assert.equal(verified.words.length,120);
  assert.equal(verified.verified,true);
  assert.deepEqual(new Set(values(verified.words)),new Set(words));
  console.log('PASS: all 120 unique words collected beyond the 30 visible rows');

  const duplicate=await scan([...words,'単語1','単語2'],120);
  assert.equal(duplicate.words.length,120);
  assert.equal(duplicate.verified,true);
  console.log('PASS: duplicate values and inactive recycled row excluded');

  const incomplete=await scan(words,121);
  assert.equal(incomplete.verified,false);
  assert.equal(incomplete.words.length,120);
  const unverified=await scan(words,null);
  assert.equal(unverified.verified,false);
  console.log('PASS: count mismatch or missing expected count never marks a list verified');

  const cancelled=await scan(words,120,{cancelAt:35});
  assert.equal(cancelled.cancelled,true);
  assert.equal(cancelled.words.length,0);
  console.log('PASS: cancellation discards partial data and restores the starting position');

  const lazy=await scan(words.slice(0,60),120,{lazyMore:words.slice(60)});
  assert.equal(lazy.words.length,120);
  assert.equal(lazy.verified,true);
  console.log('PASS: additional lazy-loaded rows collected after reaching the initial bottom');

  const latin=Array.from({length:80},(_,i)=>'palabra'+String(i+1));
  const other=await scan(latin,80,{language:'es'});
  assert.equal(other.verified,true);
  assert.equal(other.words.length,80);
  console.log('PASS: non-Japanese synthetic vocabulary list exports without character filtering');
})().catch(error=>{console.error(error);process.exitCode=1;});
