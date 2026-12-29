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
  '    globalThis.testApi={wordFromRow,textWord,findScroller,collectWords,sortWords,validLanguage,localDate,knownFilterDetected}; return;\n'+marker),sandbox);
const api=sandbox.testApi;
const values=x=>Array.from(x);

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
