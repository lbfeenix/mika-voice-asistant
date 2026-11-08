const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const scripts=[];let release;
const window={HlasSettings:{ready:new Promise(r=>release=r)}};
const document={createElement:()=>({}),body:{append(node){scripts.push(node);setImmediate(()=>node.onload());}},getElementById:()=>({textContent:''})};
const settle=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));};
(async()=>{
  vm.runInNewContext(fs.readFileSync('web/boot.js','utf8'),{window,document});
  await settle();assert.deepEqual(scripts.map(s=>s.src),['/i18n.js','/settings.js'],'No microphone/chat controller may start before restored settings');
  release();await settle();
  assert.ok(scripts.findIndex(s=>s.src==='/settings.js')<scripts.findIndex(s=>s.src==='/listen.js'));
  assert.ok(scripts.findIndex(s=>s.src==='/microphone-indicator.js')<scripts.findIndex(s=>s.src==='/listen.js'));
  assert.ok(scripts.findIndex(s=>s.src==='/expressions.js')<scripts.findIndex(s=>s.src==='/speech.js'));
  assert.equal(scripts.at(-1).src,'/vendor/avatar.bundle.js');assert.equal(scripts.at(-1).type,'module');
  assert.equal(scripts.find(s=>s.src==='/music-ui.mjs').type,'module');
  console.log('OK: settings restoration completes before voice/chat controllers and avatar start.');
})().catch(e=>{console.error(e);process.exitCode=1;});
