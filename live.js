// SB Gold Pro: Phone view. A tiny read-only web page served on the local network, so a phone on the same Wi-Fi can watch the Scan screen.
const http = require('http');
const os = require('os');

let server = null, port = 0, key = '', snapshot = null, snapAt = 0;

const PAGE = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0F172A"><title>SB Gold Pro · Live view</title>
<style>
:root{--ink:#EEF1F6;--panel:#fff;--line:#DAE0EA;--bone:#0F172A;--bone2:#5B6677;--bar:#0F172A;--acc:#E8431F;--ok:#0E8F5A;--warn:#B45309;--bad:#B91C1C}
body.check{--acc:#0E8F5A}
*{box-sizing:border-box}html,body{margin:0}
body{background:var(--ink);color:var(--bone);font:16px/1.4 "DM Sans",system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased;padding-bottom:40px}
header{background:var(--bar);color:#fff;border-bottom:4px solid var(--acc);padding:12px 16px;padding-top:calc(12px + env(safe-area-inset-top));display:flex;align-items:center;gap:10px;position:sticky;top:0;z-index:5}
header b{font:800 18px "Bricolage Grotesque","Arial Black",system-ui,sans-serif;color:#E2B54A;letter-spacing:.02em}
header b i{font-style:normal;background:#E2B54A;color:#0B0B0C;font-size:10px;padding:2px 6px;border-radius:5px;margin-left:6px;vertical-align:3px}
header .st{margin-left:auto;font-size:13px;color:#B9C2D2;display:flex;align-items:center;gap:7px}
.dot{width:10px;height:10px;border-radius:50%;background:#41D394}.off .dot{background:#EF4444}
.wrap{padding:14px;max-width:640px;margin:0 auto}
.tabs{display:flex;gap:8px;margin-bottom:12px}
.tabs button{flex:1;font-weight:700;font-size:15px;font-family:inherit;padding:11px;border-radius:12px;border:2px solid var(--line);background:#fff;color:var(--bone)}
.tabs button.on{background:var(--bone);color:#fff;border-color:var(--bone)}
.stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px}
.stat{background:var(--panel);border:2px solid var(--line);border-radius:14px;padding:10px 14px}.stat span{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--bone2);display:block}.stat b{font:800 26px "Bricolage Grotesque","Arial Black",system-ui,sans-serif}
.flash{border-radius:14px;padding:12px 14px;font-weight:700;margin-bottom:12px;background:#fff;border:2px solid var(--line);min-height:50px;display:flex;align-items:center;gap:10px}
.flash.ok{background:#DDF4E8;border-color:var(--ok)}.flash.dup{background:#FEF3C7;border-color:var(--warn)}.flash.unknown{background:#FEE2E2;border-color:var(--bad)}
.flash small{font-weight:500;color:var(--bone2)}
.card{background:var(--panel);border:2px solid var(--line);border-radius:20px;padding:16px;margin-bottom:12px}
.top{display:flex;gap:14px;align-items:stretch}
.plate{background:var(--bar);color:#fff;border-radius:18px;min-width:128px;padding:10px 12px 14px;text-align:center;box-shadow:inset 0 -9px 0 var(--acc);display:flex;flex-direction:column;justify-content:center}
.plate small{font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#B9C2D2}
.plate em{font:800 78px/1 "Bricolage Grotesque","Arial Black",system-ui,sans-serif;font-style:normal;margin-top:2px}
.meta{flex:1;min-width:0}.meta .buyer{font:800 22px/1.15 "Bricolage Grotesque","Arial Black",system-ui,sans-serif;word-break:break-word}
.meta .cnt{margin-top:8px;font:800 34px "Bricolage Grotesque","Arial Black",system-ui,sans-serif}.meta .cnt span{font:500 14px "DM Sans",system-ui,sans-serif;color:var(--bone2);margin-left:6px}
.tag{display:inline-block;font-size:12px;font-weight:700;padding:3px 10px;border-radius:999px;margin:6px 6px 0 0;background:#E5E9F0}.tag.ok{background:#DDF4E8;color:#075F3B}.tag.warn{background:#FEF3C7;color:#8A4B06}.tag.bad{background:#FEE2E2;color:#991B1B}.tag.info{background:#DBEAFE;color:#1E40AF}
.bar{height:10px;border-radius:6px;background:#E5E9F0;margin:14px 0 8px;overflow:hidden}.bar i{display:block;height:100%;background:var(--acc);transition:width .3s}
.item{display:flex;align-items:center;gap:10px;padding:10px 12px;border:2px solid var(--line);border-radius:12px;margin-top:8px;background:#fff}
.item .tick{width:24px;height:24px;border-radius:50%;border:2px solid var(--line);display:grid;place-items:center;font-size:14px;color:#fff;flex:none}
.item.done{background:#E8F7EF;border-color:#BCE5CF}.item.done .tick{background:var(--ok);border-color:var(--ok)}
.item.shop{border-style:dashed;border-color:#E5C25A}
.item .nm{flex:1;min-width:0;font-weight:600;word-break:break-word}.item .nm small{display:block;font-size:11px;font-weight:700;color:#A16207;text-transform:uppercase}
.item .cd{font-size:12px;font-weight:700;background:#EEF1F6;border-radius:8px;padding:2px 8px;color:var(--bone2)}.item .px{font-weight:700;font-size:13px}
.row2{display:flex;align-items:center;gap:10px;padding:11px 4px;border-bottom:1px solid var(--line)}.row2:last-child{border:0}.row2 .tn{background:var(--bar);color:#fff;border-radius:9px;min-width:38px;text-align:center;font-weight:800;padding:3px 6px}.row2 b{flex:1;min-width:0;word-break:break-word}.row2 span.l{font-weight:700;color:var(--bone2);font-size:14px}
.empty{text-align:center;color:var(--bone2);padding:36px 10px}
.empty em{font:800 70px "Bricolage Grotesque","Arial Black",system-ui,sans-serif;font-style:normal;color:#C5CDDA;display:block}
.off #body{opacity:.45}
</style></head><body><header><b>SB GOLD<i>PRO</i></b><span class="st" id="st"><span class="dot"></span><span id="stt">Connecting…</span></span></header>
<div class="wrap"><div class="tabs"><button id="t1" class="on">Scan screen</button><button id="t2">What's left</button></div><div id="body"></div></div>
<script>
const KEY=new URLSearchParams(location.search).get('k')||'';let snap=null,tab=1,lastTs=0,lastOk=0,lock=null;
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>n==null?'':'£'+Number(n).toFixed(2);
function dur(ms){if(ms==null)return'–';const s=Math.floor(ms/1000),h=Math.floor(s/3600),m=Math.floor(s%3600/60);return h?h+'h '+m+'m':m?m+'m '+(s%60)+'s':s+'s'}
function render(){
  if(!snap){document.getElementById('body').innerHTML='<div class="empty"><em>…</em>Waiting for SB Gold</div>';return}
  document.body.classList.toggle('check',snap.mode==='check');
  const ck=snap.mode==='check',s=snap.stats,t=snap.tray;let h='';
  h+='<div class="stats"><div class="stat"><span>'+(ck?'Trays checked':'Trays complete')+'</span><b style="color:var(--acc)">'+s.done+' / '+s.trays+'</b></div><div class="stat"><span>Items '+(ck?'checked':'in trays')+'</span><b>'+s.items+' / '+s.itemsTotal+'</b></div></div>';
  if(tab===1){
    const l=snap.last,cls=l?(l.res==='unknown'?'unknown':l.res==='dup'?'dup':'ok'):'';
    h+='<div class="flash '+cls+'" id="fl">'+(l?('<div>'+esc(l.code)+' <small>'+(l.res==='unknown'?'not found':l.res==='dup'?'already done, tray '+esc(l.tray):'tray '+esc(l.tray)+(l.res==='manual'?' · by hand':''))+'</small></div>'):'<small>Nothing scanned yet.</small>')+(snap.paused?'<span class="tag warn" style="margin-left:auto">Paused</span>':'')+'</div>';
    if(!t){h+='<div class="card empty"><em>#</em>'+(s.trays?'Waiting for the next scan':'No show loaded')+'</div>';}
    else{
      const pct=t.total?Math.round(t.n/t.total*100):0;
      h+='<div class="card"><div class="top"><div class="plate"><small>'+(ck?'Check for tray':'Put it in tray')+'</small><em>'+esc(t.no)+'</em></div><div class="meta"><div class="buyer">'+esc(t.buyer)+'</div><div class="cnt">'+t.n+'<span>of '+t.total+' '+(ck?'checked':'packed')+'</span></div><div>'
        +(t.collection?'<span class="tag info">FOR COLLECTION</span>':'')+'<span class="tag '+(t.fin?'ok':'warn')+'">'+(t.fin?(ck?'Tray checked':'Tray complete'):(t.forced?'Completed by hand':'In progress'))+'</span>'+(t.forced?'<span class="tag bad">Final check not finished</span>':'')+(t.noLabel?'<span class="tag bad">No shipping label</span>':'')+'</div></div></div>'
        +'<div class="bar"><i style="width:'+pct+'%"></i></div>'
        +t.items.map(i=>'<div class="item'+(i.done?' done':'')+(i.shop?' shop':'')+'"><span class="tick">'+(i.done?'✓':'')+'</span><div class="nm">'+(i.shop?'<small>Shop item, check by hand</small>':'')+esc(i.name)+'</div>'+(i.code?'<span class="cd">'+esc(i.code)+'</span>':'')+(i.price!=null?'<span class="px">'+fmt(i.price)+'</span>':'')+'</div>').join('')+'</div>';
    }
    h+='<div class="stat" style="margin-top:0"><span>Time on this show'+(s.paused?' · paused':'')+'</span><b>'+dur(s.elapsed)+'</b></div>';
  }else{
    h+='<div class="card">'+(snap.left.length?snap.left.map(r=>'<div class="row2"><span class="tn">'+esc(r.no)+'</span><b>'+esc(r.buyer)+'</b><span class="l">'+r.left+' left</span></div>').join(''):'<div class="empty">Nothing left in this pass.</div>')+(snap.leftMore?'<p class="empty" style="padding:10px">and '+snap.leftMore+' more trays</p>':'')+'</div>';
  }
  document.getElementById('body').innerHTML=h;
  if(snap.last&&snap.last.ts!==lastTs){lastTs=snap.last.ts;try{navigator.vibrate&&navigator.vibrate(snap.last.res==='unknown'?[80,60,80]:30)}catch(e){}}
}
async function poll(){
  try{const r=await fetch('/state?k='+encodeURIComponent(KEY),{cache:'no-store'});if(r.status===403){document.getElementById('stt').textContent='Wrong link';document.body.classList.add('off');return}
    const j=await r.json();snap=j.snap;lastOk=Date.now();document.body.classList.remove('off');document.getElementById('stt').textContent=j.age>8000?'PC not updating':'Live';render();}
  catch(e){document.body.classList.add('off');document.getElementById('stt').textContent='Lost connection'}
}
document.getElementById('t1').onclick=()=>{tab=1;t1.className='on';t2.className='';render()};
document.getElementById('t2').onclick=()=>{tab=2;t2.className='on';t1.className='';render()};
async function wake(){try{if(navigator.wakeLock&&document.visibilityState==='visible')lock=await navigator.wakeLock.request('screen')}catch(e){}}
document.addEventListener('visibilitychange',wake);wake();
setInterval(poll,700);poll();
</script></body></html>`;

function addresses() {
  const out = [], n = os.networkInterfaces();
  Object.keys(n).forEach(name => (n[name] || []).forEach(i => { if (i.family === 'IPv4' && !i.internal && !/^169\.254\./.test(i.address)) out.push({ name, address: i.address }); }));
  return out;
}
function urls() { return server ? addresses().map(a => `http://${a.address}:${port}/?k=${key}`) : []; }

function handler(req, res) {
  let u; try { u = new URL(req.url, 'http://x'); } catch (e) { res.writeHead(400); return res.end(); }
  if (u.searchParams.get('k') !== key) { res.writeHead(403, { 'Content-Type': 'text/plain' }); return res.end('Wrong link. Open the address shown in SB Gold, Settings, Phone view.'); }
  if (u.pathname === '/state') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ snap: snapshot, age: snapAt ? Date.now() - snapAt : null }));
  }
  if (u.pathname === '/' || u.pathname === '/index.html') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(PAGE); }
  res.writeHead(404); res.end();
}

function start(opts) {
  return new Promise(resolve => {
    stop();
    key = String((opts && opts.key) || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 24) || Math.random().toString(36).slice(2, 8);
    const want = Math.min(65000, Math.max(1024, parseInt(opts && opts.port, 10) || 8765));
    let tries = 0;
    const attempt = (p) => {
      const s = http.createServer(handler);
      s.on('error', (e) => { if (e.code === 'EADDRINUSE' && tries < 10) { tries++; attempt(p + 1); } else resolve({ ok: false, error: e.message }); });
      s.listen(p, '0.0.0.0', () => { server = s; port = p; resolve({ ok: true, port, key, urls: urls() }); });
    };
    attempt(want);
  });
}
function stop() { if (server) { try { server.close(); } catch (e) {} server = null; } snapshot = null; snapAt = 0; }
function push(s) { snapshot = s; snapAt = Date.now(); return true; }
function info() { return { running: !!server, port, key, urls: urls() }; }

module.exports = { start, stop, push, info };
