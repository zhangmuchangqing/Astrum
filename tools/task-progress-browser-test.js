/* ASTRUM · 研究任务进度 UI 浏览器测试（UX-02）
 *
 * 通过真实页面与 __astrum.ask 入口，替换 ControlBridge 返回受控事件序列：
 *  - 暂停保存失败：同批 task.paused + task.persist_failed 不得闪出或提示“任务已暂停”；
 *  - 暂停持久化确认：事件齐全后显示已暂停、暂停按钮禁用；
 *  - 点击取消立即文案是“取消中”，不得提前宣称“已取消”。
 *
 * 用法：node tools/task-progress-browser-test.js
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
      var p = self.pending[m.id];
      delete self.pending[m.id];
      if (m.error) p.reject(new Error(m.error.message)); else p.resolve(m.result);
    }
  });
}
Cdp.prototype.send = function (method, params) {
  var self = this;
  return this.ready.then(function () {
    return new Promise(function (resolve, reject) {
      var id = ++self.id;
      self.pending[id] = { resolve: resolve, reject: reject };
      self.ws.send(JSON.stringify({ id: id, method: method, params: params || {} }));
    });
  });
};
Cdp.prototype.eval = function (expr, ms) {
  return this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })
    .then(function (r) {
      if (r && r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'eval exception');
      return r && r.result ? r.result.value : undefined;
    });
};

var results = [];
function ok(name, cond, extra) { results.push({ n: name, p: !!cond, x: extra == null ? '' : String(extra) }); }

function stubBridge(seq, result, delay) {
  return `(function(){
    window.AstroControlBridge.canControl = function(){ return true; };
    window.AstroControlBridge.runWithRoute = function(info, q, ctx, cfg, opts){
      return new Promise(function(resolve){
        opts.onTask('task-ux-1');
        setTimeout(function(){
          ${JSON.stringify(seq)}.forEach(function(ev){ opts.onEvent(ev); });
        }, 30);
        setTimeout(function(){ resolve(${JSON.stringify(result)}); }, ${delay || 260});
      });
    };
    return 'ok';
  })()`;
}

(async function main() {
  var profile = path.join(os.tmpdir(), 'astrum_ux02_' + process.pid + '_' + Date.now());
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
    await cdp.send('Runtime.enable');
    for (var i = 0; i < 160; i++) {
      var ready = await cdp.eval('!!(window.__astrum && window.AstroTaskProgress && window.AstroControlBridge)');
      if (ready) break;
      await sleep(200);
    }

    /* 场景一：暂停保存失败 */
    var stub1 = await cdp.eval(stubBridge([
      { type: 'step.started', stepId: 's1', payload: {} },
      { type: 'step.ok', stepId: 's1', payload: {} },
      { type: 'step.started', stepId: 's2', payload: {} },
      { type: 'task.pause_requested', payload: { reason: 'user' } },
      { type: 'step.paused', stepId: 's2', payload: { reason: 'pause' } },
      { type: 'task.paused', payload: { reason: 'user' } },
      { type: 'task.persist_failed', payload: { reason: 'pause' } }
    ], { verdict: 'PAUSE_PERSIST_FAILED', paused: false, pauseRequested: true, error: 'PERSIST_TX_FAILED',
      answer: null, control: { state: { id: 'task-ux-1', steps: [] } } }, 320));
    ok('场景一 桥接替换成功', stub1 === 'ok');
    await cdp.eval("window.__astrum.ask('研究 M42 最新进展'); 'asked'");
    var ui1 = null;
    for (var p1 = 0; p1 < 120; p1++) {
      ui1 = await cdp.eval(`(function(){
        var t=document.querySelector('.thinking');
        var rs=t?t.querySelector('.run-state'):null;
        var steps=t?Array.prototype.map.call(t.querySelectorAll('.run-step'),function(r){return r.getAttribute('data-status');}):[];
        return { hasThinking:!!t, phase:rs?rs.getAttribute('data-phase'):null, text:rs?rs.textContent:'',
          role:rs?rs.getAttribute('role'):null, live:rs?rs.getAttribute('aria-live'):null,
          steps:steps, body:document.body.innerText };
      })()`);
      if (ui1 && ui1.phase === 'pause_failed') break;
      await sleep(20);
    }
    ok('场景一 进度状态区存在且可访问', ui1 && ui1.hasThinking && ui1.role === 'status' && ui1.live === 'polite',
      JSON.stringify({ role: ui1 && ui1.role, live: ui1 && ui1.live }));
    ok('场景一 保存失败不显示已暂停', ui1 && ui1.phase === 'pause_failed' &&
      /暂停保存失败/.test(ui1.text || '') && !/已暂停（已保存/.test(ui1.text || ''), ui1 && ui1.text);
    ok('场景一 步骤状态真实累积', ui1 && ui1.steps.length === 2 && ui1.steps[0] === 'ok' && ui1.steps[1] === 'paused',
      JSON.stringify(ui1 && ui1.steps));
    await sleep(360);
    var after1 = await cdp.eval(`(function(){
      return { toast:(document.getElementById('toast')||{}).textContent||'',
        lastAnswer:(document.querySelector('#thread .msg.bot:last-child .answer')||{}).innerText||'' };
    })()`);
    ok('场景一 失败后不提示“任务已暂停，可从任务列表继续”',
      after1 && after1.toast.indexOf('任务已暂停，可从任务列表继续') < 0 &&
      after1.lastAnswer.indexOf('任务已暂停，可从任务列表继续') < 0,
      JSON.stringify({ toast: after1 && after1.toast }));
    ok('场景一 失败后明确提示未进入已暂停', after1 && /暂停保存失败/.test(after1.toast + after1.lastAnswer),
      after1 && (after1.toast || after1.lastAnswer.slice(0, 80)));

    /* 场景二：暂停持久化确认成功 */
    await cdp.eval(stubBridge([
      { type: 'step.started', stepId: 'p1', payload: {} },
      { type: 'task.pause_requested', payload: { reason: 'user' } },
      { type: 'step.paused', stepId: 'p1', payload: { reason: 'pause' } },
      { type: 'task.paused', payload: { reason: 'user' } }
    ], { paused: true, verdict: 'PAUSED', resumable: true, answer: null,
      control: { state: { id: 'task-ux-2', steps: [] } } }, 360));
    await cdp.eval("window.__astrum.ask('研究 M42 的观测历史'); 'asked'");
    var ui2 = null;
    for (var p2 = 0; p2 < 120; p2++) {
      ui2 = await cdp.eval(`(function(){
        var t=document.querySelector('.thinking');
        var rs=t?t.querySelector('.run-state'):null;
        var pb=t?Array.prototype.filter.call(t.querySelectorAll('button'),function(b){return /暂停/.test(b.textContent);})[0]:null;
        var lb=t?t.querySelector('span:not(.wave)'):null;
        return { phase:rs?rs.getAttribute('data-phase'):null, text:rs?rs.textContent:'',
          btn:pb?pb.textContent:'', disabled:pb?pb.disabled:null, label:lb?lb.textContent:'' };
      })()`);
      if (ui2 && ui2.phase === 'paused') break;
      await sleep(20);
    }
    ok('场景二 持久化确认后显示已暂停', ui2 && ui2.phase === 'paused' &&
      /已暂停（已保存到本机任务记录）/.test(ui2.text || ''), JSON.stringify(ui2));
    ok('场景二 暂停按钮与标题一致', ui2 && ui2.btn === '已暂停' && ui2.disabled === true && ui2.label === '已暂停',
      JSON.stringify(ui2));
    await sleep(360);
    var toast2 = await cdp.eval("(document.getElementById('toast')||{}).textContent||''");
    ok('场景二 成功暂停后提示可从任务列表继续', /任务已暂停，可从任务列表继续/.test(toast2 || ''), toast2);

    /* 场景三：取消中不冒充已取消 */
    await cdp.eval(stubBridge([
      { type: 'step.started', stepId: 'c1', payload: {} }
    ], { cancelled: true, verdict: 'ABORTED' }, 500));
    await cdp.eval("window.__astrum.ask('研究 M42 的脉冲星'); 'asked'");
    for (var p3 = 0; p3 < 120; p3++) {
      var hasCancel = await cdp.eval("(function(){var t=document.querySelector('.thinking');return !!(t&&Array.prototype.some.call(t.querySelectorAll('button'),function(b){return b.textContent==='取消';}));})()");
      if (hasCancel) break;
      await sleep(20);
    }
    var cancelUi = await cdp.eval(`(function(){
      var t=document.querySelector('.thinking');
      var bs=t?Array.prototype.slice.call(t.querySelectorAll('button')):[];
      var cb=bs.filter(function(b){return b.textContent==='取消';})[0];
      if(!cb) return {clicked:false, hasThinking:!!t, buttons:bs.map(function(b){return b.textContent;}),
        html:t?t.outerHTML.slice(0,200):'', busy:!!document.querySelector('.thinking')};
      cb.click();
      var rs=t.querySelector('.run-state');
      var lb=t.querySelector('span:not(.wave)');
      return { clicked:true, phase:rs?rs.getAttribute('data-phase'):null, text:rs?rs.textContent:'',
        label:lb?lb.textContent:'' };
    })()`);
    ok('场景三 点击取消后显示取消中', cancelUi && cancelUi.clicked && cancelUi.phase === 'cancelling' &&
      /取消中/.test(cancelUi.text || '') && !/^已取消/.test(cancelUi.text || '') &&
      /取消中/.test(cancelUi.label || '') && !/^已取消/.test(cancelUi.label || ''), JSON.stringify(cancelUi));
  } finally {
    try { if (cdp && cdp.ws) cdp.ws.close(); } catch (e) {}
    try { cp.execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch (e) {}
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  }
  results.forEach(function (r) { console.log((r.p ? 'PASS' : 'FAIL') + ' | ' + r.n + (r.x ? ' | ' + r.x : '')); });
  var pass = results.filter(function (r) { return r.p; }).length;
  console.log('RESULT ' + pass + '/' + results.length);
  process.exit(pass === results.length ? 0 : 1);
})().catch(function (e) {
  console.log('FATAL ' + (e && e.stack || e));
  process.exit(1);
});
