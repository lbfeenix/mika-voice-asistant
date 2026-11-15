const assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM,VirtualConsole}=require('jsdom');
for(const conversation of [false,true]){
  const errors=[],virtualConsole=new VirtualConsole();
  virtualConsole.on('jsdomError',error=>errors.push(error));
  const dom=new JSDOM(fs.readFileSync('web/index.html','utf8'),{url:'http://localhost:8765',runScripts:'outside-only',virtualConsole});
  const w=dom.window,d=w.document,el=id=>d.getElementById(id);
  w.eval(fs.readFileSync('web/conversation.js','utf8'));
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
  const catalogs=Object.fromEntries(['cs','en'].map(code=>[code,JSON.parse(fs.readFileSync(`web/locales/${code}.json`,'utf8'))]));
  w.HlasI18n={language:'cs',sourceText:node=>node.textContent,t:text=>catalogs[w.HlasI18n.language][text]||text};
  const memoryCommands={cs:['zapamatuj si'],en:['remember that']};
  w.HlasSettings={get:key=>key==='memoryCommandsByLanguage'?memoryCommands:undefined};
  let loaded=false,items=[];
  w.addEventListener('hlas:command-catalog',event=>{event.detail.items.push(...items);event.detail.ready=loaded;});
  w.eval(fs.readFileSync('web/help.js','utf8'));
  const button=el('openCommands'),dialog=el('commandsDialog');
  assert.equal(button.previousElementSibling.id,'openHelp');
  button.click();assert.equal(dialog.open,true);
  assert.match(el('commandsRows').textContent,/Ahoj Miko/);
  assert.match(el('commandsRows').textContent,/Miko Ahoj/);
  assert.match(el('commandsRows').textContent,/Miko, zapamatuj si …/);
  assert.match(el('commandsRows').textContent,/Uloží uvedený text do vzpomínek/);
  assert.match(el('commandsStatus').textContent,/načtení knihovny/);
  loaded=true;items=[
    {id:'one',name:'<b>First</b>',rules:{commands:['Wave!'],events:['wake']}},
    {id:'two',name:'Second',rules:{commands:['wave'],events:['stop']}},
    {id:'three',name:'Dance clip',rules:{commands:[],danceEnabled:true,danceBpm:120}},
    {id:'four',name:'Disabled command',rules:{commands:[]}}
  ];
  w.dispatchEvent(new w.Event('hlas:local-commands-changed'));
  assert.equal(el('commandsStatus').textContent,'');
  let animationRows=[...el('commandsRows').rows].filter(row=>row.cells[1].textContent==='Přehraje animaci');
  assert.equal(animationRows.length,1);
  assert.equal(animationRows[0].cells[2].textContent,'<b>First</b>\nSecond');
  assert.equal(el('commandsRows').querySelector('b'),null,'Animation names must be plain text');
  assert.match(el('commandsRows').textContent,/Dance clip/);
  assert.doesNotMatch(el('commandsRows').textContent,/Disabled command/);
  el('assistantAddress').value='Amy';el('assistantAddress').dispatchEvent(new w.Event('input'));
  assert.match(el('commandsRows').textContent,/Amy, Wave!/);
  el('wakePhrase').value='Hello\nHi';el('wakePhrase').dispatchEvent(new w.Event('input'));
  assert.match(el('commandsRows').textContent,/Hi Amy/);
  w.HlasI18n.language='en';w.dispatchEvent(new w.Event('hlas:ui-language'));
  assert.match(el('commandsRows').textContent,/Play an animation/);
  items=[];w.dispatchEvent(new w.Event('hlas:animation-rules'));
  assert.doesNotMatch(el('commandsRows').textContent,/Second/);
  el('communicationLanguage').value='en';w.dispatchEvent(new w.Event('hlas:communication-language'));
  assert.match(el('commandsRows').textContent,/Amy, remember that …/);
  assert.doesNotMatch(el('commandsRows').textContent,/zapamatuj si/);
  const memoryEvent={event:'memory-save',enabled:true,phrases:memoryCommands,animations:[]};
  w.HlasReactions={unified:true,library:[memoryEvent],definition:event=>event===memoryEvent.event?memoryEvent:null,label:()=> 'Save a memory'};w.dispatchEvent(new w.Event('hlas:local-commands-changed'));
  assert.match(el('commandsRows').textContent,/Amy, remember that …/);
  memoryCommands.en=[];w.dispatchEvent(new w.Event('hlas:local-commands-changed'));
  assert.doesNotMatch(el('commandsRows').textContent,/remember that/);
  el('closeCommands').click();assert.equal(dialog.open,false);assert.equal(d.activeElement,button);
  assert.deepEqual(errors,[],'Command overview events must not produce uncaught errors');
  dom.window.close();
}
console.log('OK: Command overview on both pages, current phrases, shared animations, live updates, translations, safe names and close focus.');
