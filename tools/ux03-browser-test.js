/* ASTRUM · UX-03 运行模式/附件透明度浏览器测试 */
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
      setTimeout(function () { if (self.pending[id]) { delete self.pending[id]; reject(new Error('timeout')); } }, ms || 20000);
    });
  }).then(function (r) { return r && r.result ? r.result.value : undefined; });
};

var results = [];
function ok(name, cond, extra) { results.push({ n: name, p: !!cond, x: extra == null ? '' : String(extra) }); }

(async function main() {
  var profile = path.join(os.tmpdir(), 'astrum_ux03_' + process.pid + '_' + Date.now());
  fs.mkdirSync(profile, { recursive: true });
  var url = 'file:///' + ROOT.replace(/\\/g, '/') + '/index.html';
  var child = cp.spawn(findChrome(), ['--headless=new', '--disable-gpu', '--no-sandbox', '--disable-extensions',
    '--user-data-dir=' + profile, '--remote-debugging-port=0', url], { stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true });
  var cdp = null;
  try {
    var port = await readPort(profile);
    if (!port) throw new Error('DevToolsActivePort 未就绪');
    var list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
    var page = list.filter(function (p) { return p.type === 'page'; })[0];
    cdp = new Cdp(new WebSocket(page.webSocketDebuggerUrl));
    await cdp.eval('1');
    for (var i = 0; i < 160; i++) {
      if (await cdp.eval('!!(window.__astrum && window.AstroRunModeView && window.AstroRunGuard && window.I18N)')) break;
      await sleep(200);
    }

    /* 1) 提交前：当前配置区，不把配置说成已使用 */
    var before = await cdp.eval(`(function(){
      var line=document.getElementById('runModeLine');
      return { exists:!!line, text:line?line.textContent:'', state:line?line.getAttribute('data-mode-state'):'',
        role:line?line.getAttribute('role'):'' };
    })()`);
    ok('提交前显示当前配置摘要', before && before.exists && before.state === 'configured' &&
      /当前配置/.test(before.text) && /本地计算/.test(before.text) && /知识库/.test(before.text), before && before.text);
    ok('配置摘要不谎称已使用 Agent/模型', before && !/已使用/.test(before.text) && !/已发送/.test(before.text));

    /* 2) 附件：本机解析成功 + 本地来源不发送模型 + 移除后清空 */
    var att = await cdp.eval(`(async function(){
      var inp=document.getElementById('fileInput');
      var dt=new DataTransfer();
      dt.items.add(new File(['hello astronomy'], 'note.txt', {type:'text/plain'}));
      inp.files=dt.files;
      inp.dispatchEvent(new Event('change', {bubbles:true}));
      await new Promise(function(r){setTimeout(r,600);});
      var tray=document.getElementById('attachTray');
      var st=tray.querySelector('.atch-status');
      var use=tray.querySelector('.atch-use');
      var foot=tray.querySelector('.atch-foot');
      var out={ hidden:tray.hidden, status:st?st.textContent:'', statusData:st?st.getAttribute('data-status'):'',
        use:use?use.textContent:'', foot:foot?foot.textContent:'',
        chipStatus:(tray.querySelector('.atch')||{}).getAttribute?tray.querySelector('.atch').getAttribute('data-attach-status'):'' };
      var x=tray.querySelector('.atch-x');
      if(x) x.click();
      await new Promise(function(r){setTimeout(r,100);});
      out.afterRemove=tray.querySelectorAll('.atch').length;
      out.hiddenAfter=tray.hidden;
      return out;
    })()`, 10000);
    ok('附件逐项显示解析成功状态', att && att.statusData === 'ready' && /解析成功（本机）/.test(att.status), JSON.stringify(att));
    ok('附件明确区分本机解析与模型使用', att && /仅在本机使用，不会发送给模型/.test(att.use || '') && /本机浏览器解析/.test(att.foot || ''));
    ok('移除附件后托盘清空', att && att.afterRemove === 0 && att.hiddenAfter === true, JSON.stringify({ n: att && att.afterRemove, h: att && att.hiddenAfter }));

    /* 3) 提交后：本次计划摘要（本地问题，不伪造联网/Agent） */
    await cdp.eval("window.__astrum.ask('M42 是什么'); 'asked'");
    for (var w = 0; w < 80; w++) {
      var pl = await cdp.eval(`(function(){var l=document.getElementById('runModeLine');return l?l.getAttribute('data-mode-state')+':'+l.textContent:'';})()`);
      if (/^planned:/.test(pl)) break;
      await sleep(50);
    }
    var planned = await cdp.eval(`(function(){var l=document.getElementById('runModeLine');return {state:l.getAttribute('data-mode-state'),text:l.textContent};})()`);
    ok('提交后显示本次计划而非已执行', planned && planned.state === 'planned' && /本次计划/.test(planned.text), planned && planned.text);
    ok('本地问题计划不谎称将调用模型/Agent', planned && /模型表述：不调用/.test(planned.text) && /Agent：未开启/.test(planned.text));

    /* 4) 实际执行摘要：只读答案证据字段 */
    var actual = await cdp.eval(`(function(){
      var th=document.getElementById('thread');
      th.innerHTML='';
      window.__astrum.renderAnswer({query:'测试',intent:'knowledge-target',targets:[],trace:[],
        sections:[{kind:'verdict',head:'测试结论。'}],
        meta:{register:'pop',tier:'infer',confidence:0.8,quality:{mode:'C',passed:true,issues:[],unsupportedNumbers:[]},
          execution:{runtimeEnabled:true,mode:'agent',executedAgents:['literature'],planner:{source:'llm'}},
          sourcePlan:{rows:[{key:'user',status:'hit'},{key:'external',status:'ok'},{key:'system',status:'hit'}]},
          cloudExpression:{sourceId:'openai',code:'ok',fallback:false},
          attachmentsRequest:{texts:['note.txt'],images:[],status:'sent'}
        }},{state:{id:'t-act',steps:[]}});
      var line=th.querySelector('.run-actual');
      return { text:line?line.textContent:'', state:line?line.getAttribute('data-state'):'' };
    })()`, 10000);
    ok('答案实际执行摘要显示模型/Agent/附件证据', actual && /实际执行/.test(actual.text) &&
      /模型表述已调用/.test(actual.text) && /Agent 实际执行 1 个/.test(actual.text) &&
      /模型请求已提交附件 1 个/.test(actual.text) && /规划：LLM 生成/.test(actual.text), actual && actual.text);

    /* 5) 失败回退标注 */
    var fb = await cdp.eval(`(function(){
      var th=document.getElementById('thread'); th.innerHTML='';
      window.__astrum.renderAnswer({query:'测试2',intent:'knowledge-target',targets:[],trace:[],
        sections:[{kind:'verdict',head:'保留证据链结论。'}],
        meta:{register:'pop',tier:'infer',confidence:0.8,quality:{mode:'C',passed:true,issues:[],unsupportedNumbers:[]},
          execution:{runtimeEnabled:false,mode:'legacy',executedAgents:[]},
          sourcePlan:{rows:[{key:'external',status:'failed'}]},
          llmExecution:{provider:'openai',requestStatus:'sent',responseStatus:'failed',errorCode:'rate_limit'}
        }},{state:{id:'t-fb',steps:[]}});
      var line=th.querySelector('.run-actual');
      return { text:line?line.textContent:'', state:line?line.getAttribute('data-state'):'' };
    })()`, 10000);
    ok('失败回退实际摘要明确标注', fb && fb.state === 'fallback' && /模型表述失败，保留证据链结论/.test(fb.text) &&
      /失败后保留本地结果/.test(fb.text) && !/模型表述已调用/.test(fb.text), fb && fb.text);

    /* 6) 英文界面动态摘要 */
    var en = await cdp.eval(`(function(){
      window.I18N.set('en');
      window.__astrum.selectSource(window.__astrum.getSettings().sourceId);
      var line=document.getElementById('runModeLine');
      return line?line.textContent:'';
    })()`);
    ok('英文界面运行模式摘要已翻译', /Current configuration/.test(en || '') && /Local calculation/.test(en || ''), en);
    await cdp.eval("window.I18N.set('zh'); window.__astrum.selectSource(window.__astrum.getSettings().sourceId); 'ok'");
  } finally {
    if (cdp && cdp.ws) { try { cdp.ws.close(); } catch (e) {} }
    try { cp.execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch (e) {}
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  }
  results.forEach(function (r) { console.log((r.p ? 'PASS' : 'FAIL') + ' | ' + r.n + (r.x ? ' | ' + r.x : '')); });
  var pass = results.filter(function (r) { return r.p; }).length;
  console.log('RESULT ' + pass + '/' + results.length);
  process.exit(pass === results.length ? 0 : 1);
})().catch(function (e) { console.log('FATAL ' + (e && e.stack || e)); process.exit(1); });
