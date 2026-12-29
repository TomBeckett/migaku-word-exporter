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
  '    globalThis.testApi={wordFromRow,textWord,findScroller,collectWords,sortWords,validLanguage,localDate,knownFilterState,knownFilterStillValid,parseDisplayedCount,knownWordCount,additionalFiltersDetected,suggestedExpectedCount,nextExpectedValue,languageCodeFromLabel,detectedMigakuLanguage,nextLanguageValue,languageSelectionStillValid}; return;\n'+marker),sandbox);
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
