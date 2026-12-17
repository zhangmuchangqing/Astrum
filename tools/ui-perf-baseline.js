/* ASTRUM · UI 性能基线测量（零依赖，开发/评估用，不做门禁）
 *
 * 固定条件：本机 headless Chrome、file:// 加载 index.html、无网络、无 Key。
 * 输出：本地资源体积、导航耗时、短/长答案 renderAnswer 耗时与 DOM 节点、
 *       每日前沿首屏条目；只报告数据，不写死阈值、不宣称提升。
 *
 * 用法：node tools/ui-perf-baseline.js [--runs=12]
 */
'use strict';
var fs = require('fs');
var os = require('os');
var path = require('path');
var cp = require('child_process');
var ROOT = path.resolve(__dirname, '..');

function findChrome() {
  var c = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium'];
  for (var i = 0; i < c.length; i++) if (fs.existsSync(c[i])) return c[i];
  return 'chrome';
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function stats(a) {
  a = a.slice().sort(function (x, y) { return x - y; });
  var n = a.length, sum = 0;
  a.forEach(function (x) { sum += x; });
  return { n: n, median: +a[Math.floor((n - 1) / 2)].toFixed(2),
    p95: +a[Math.min(n - 1, Math.floor((n - 1) * 0.95))].toFixed(2),
    min: +a[0].toFixed(2), max: +a[n - 1].toFixed(2), mean: +(sum / n).toFixed(2) };
}
async function readPort(profile) {
  var file = path.join(profile, 'DevToolsActivePort');
  for (var i = 0; i < 120; i++) {
    if (fs.existsSync(file)) {
      var t = fs.readFileSync(file, 'utf8').split('\n');
      if (t[0]) return Number(t[0]);
    }
    await sleep(150);
  }
  return null;
}
function Cdp(ws) {
  var self = this;
  this.ws = ws; this.id = 0; this.pending = {};
  this.ready = new Promise(function (res, rej) {
    ws.addEventListener('open', function () { res(); });
    ws.addEventListener('error', function () { rej(new Error('ws error')); });
  });
  ws.addEventListener('message', function (ev) {
    var m = JSON.parse(ev.data);
    if (m.id && self.pending[m.id]) {
      var p = self.pending[m.id]; delete self.pending[m.id];
      if (m.error) p.reject(new Error(m.error.message)); else p.resolve(m.result);
    }
  });
}
Cdp.prototype.eval = function (expr, ms) {
  var self = this;
  return this.ready.then(function () {
    return new Promise(function (resolve, reject) {
      var id = ++self.id; self.pending[id] = { resolve: resolve, reject: reject };
      self.ws.send(JSON.stringify({ id: id, method: 'Runtime.evaluate',
        params: { expression: expr, returnByValue: true, awaitPromise: true } }));
      setTimeout(function () { if (self.pending[id]) { delete self.pending[id]; reject(new Error('timeout')); } }, ms || 30000);
    });
  });
};
Cdp.prototype.val = async function (expr, ms) {
  var r = await this.eval(expr, ms);
  return r && r.result ? r.result.value : undefined;
};

function localPayload() {
  var html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  var refs = [];
  var re = /(?:src|href)="([^"]+)"/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    var rel = m[1];
    if (/^(https?:|data:|#)/.test(rel)) continue;
    var f = path.join(ROOT, rel);
    if (fs.existsSync(f)) refs.push({ file: rel, bytes: fs.statSync(f).size });
  }
  var byTop = refs.slice().sort(function (a, b) { return b.bytes - a.bytes; }).slice(0, 8);
  return { htmlBytes: fs.statSync(path.join(ROOT, 'index.html')).size,
    cssBytes: fs.statSync(path.join(ROOT, 'assets', 'app.css')).size,
    refs: refs.length, totalBytes: refs.reduce(function (s, r) { return s + r.bytes; }, 0),
    top: byTop };
}

function renderExpr(kind) {
  return `(async function(){
    var thread=document.getElementById('thread');
    var evidence=[];
    for(var i=0;i<100;i++) evidence.push({title:'Paper '+i,host:'example.org',url:'https://example.org/'+i,excerpt:'Abstract '+i,sourceType:'paper',status:'supported',date:'2025-01-01'});
    var secs;
    if (${JSON.stringify(kind)} === 'short') {
      secs=[{kind:'verdict',head:'短答案：结论一句话。'},{kind:'analysis',title:'说明',paragraphs:[{role:'model',text:'这是一段简短说明。'}]}];
    } else {
      secs=[{kind:'verdict',head:'长答案：结论一句话，含关键限制。'}];
      var ps=[]; for(var j=0;j<40;j++) ps.push({role:j===39?'limitation':'model',text:'第 '+j+' 段分析内容，讨论观测方法、样本选择、系统误差与适用范围。'});
      secs.push({kind:'analysis',title:'综合研判',paragraphs:ps});
      secs.push({kind:'web',title:'检索证据',provider:'Mock',items:evidence});
      secs.push({kind:'review',title:'评审结论',passed:true,checks:[{ok:true,k:'逻辑自洽',v:'通过'}],evidenceGate:{status:'VERIFIED',validEvidenceCount:100,reasons:[],missingSources:[]}});
      secs.push({kind:'citation',title:'引用核验',verdict:'verified',total:100,supported:100,pending:0});
      secs.push({kind:'conflict',title:'来源分歧',items:[{name:'A',value:'0.75',unit:'',source:'DESI'},{name:'B',value:'0.83',unit:'',source:'Planck'}]});
    }
    var ans={query:'基线测量问题',intent:'knowledge-target',targets:[],trace:[],sections:secs,
      meta:{register:'pop',tier:'infer',confidence:0.8,quality:{mode:'C',passed:true,issues:[],unsupportedNumbers:[]}}};
    var t0=performance.now();
    window.__astrum.renderAnswer(ans,{state:{id:'task-bench',steps:[]}});
    var js=performance.now()-t0;
    var card=thread.querySelector('.msg.bot:last-child .answer');
    var t1=performance.now(); var h=card?card.offsetHeight:0; var layout=performance.now()-t1;
    var out={jsMs:+js.toFixed(2),layoutMs:+layout.toFixed(2),height:h,
      nodes:card?card.querySelectorAll('*').length:0};
    thread.innerHTML='';
    return out;
  })()`;
}

(async function main() {
  var runs = 12;
  process.argv.forEach(function (a) { if (a.indexOf('--runs=') === 0) runs = Math.max(1, parseInt(a.slice(7), 10) || 12); });
  var out = { env: { node: process.version, platform: process.platform, chrome: findChrome(), url: 'file://' + ROOT.replace(/\\/g, '/') + '/index.html', runs: runs },
    payload: localPayload() };
  var profile = path.join(os.tmpdir(), 'astrum_perf_' + process.pid + '_' + Date.now());
  fs.mkdirSync(profile, { recursive: true });
  var child = cp.spawn(findChrome(), ['--headless=new', '--disable-gpu', '--no-sandbox', '--disable-extensions',
    '--user-data-dir=' + profile, '--remote-debugging-port=0', out.env.url], { stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true });
  var cdp = null;
  try {
    var port = await readPort(profile);
    if (!port) throw new Error('DevToolsActivePort 未就绪');
    var list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
    var page = list.filter(function (p) { return p.type === 'page'; })[0];
    cdp = new Cdp(new WebSocket(page.webSocketDebuggerUrl));
    await cdp.eval('1');
    for (var i = 0; i < 160; i++) {
      if (await cdp.val('!!(window.__astrum && window.Sources && window.AstroAnswerPlan)')) break;
      await sleep(200);
    }
    out.load = await cdp.val(`(function(){
      var n=performance.getEntriesByType('navigation')[0]||{};
      return { domContentLoaded:+((n.domContentLoadedEventEnd||0)-(n.startTime||0)).toFixed(1),
        load:+((n.loadEventEnd||0)-(n.startTime||0)).toFixed(1),
        jsHeapMB: performance.memory ? +(performance.memory.usedJSHeapSize/1048576).toFixed(2) : null };
    })()`);
    var shortS = [], longS = [];
    for (var r = 0; r < runs; r++) {
      shortS.push(await cdp.val(renderExpr('short')));
      longS.push(await cdp.val(renderExpr('long')));
    }
    out.short = { js: stats(shortS.map(function (x) { return x.jsMs; })),
      layout: stats(shortS.map(function (x) { return x.layoutMs; })), nodes: shortS[shortS.length - 1].nodes,
      height: shortS[shortS.length - 1].height };
    out.long = { js: stats(longS.map(function (x) { return x.jsMs; })),
      layout: stats(longS.map(function (x) { return x.layoutMs; })), nodes: longS[longS.length - 1].nodes,
      height: longS[longS.length - 1].height };
    out.daily = await cdp.val(`(function(){
      var btn=document.getElementById('btnFrontier');
      if(btn) btn.click();
      return new Promise(function(res){ setTimeout(function(){
        var body=document.getElementById('frontierBody');
        res({ items: body?body.querySelectorAll('.fr-item').length:0,
          htmlBytes: body?body.innerHTML.length:0,
          domNodes: document.querySelectorAll('*').length });
      }, 800); });
    })()`, 10000);
  } finally {
    try { if (cdp && cdp.ws) cdp.ws.close(); } catch (e) {}
    try { cp.execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch (e) {}
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  }
  console.log(JSON.stringify(out, null, 2));
})().catch(function (e) {
  console.log('UI_PERF_FAILED ' + (e && e.message || e));
  process.exit(1);
});
