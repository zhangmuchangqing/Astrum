/* ASTRUM · UX-04 键盘/焦点/响应式/英文界面浏览器测试 */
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
Cdp.prototype.send = function (method, params) {
  var self = this;
  return this.ready.then(function () {
    return new Promise(function (resolve, reject) {
      var id = ++self.id; self.pending[id] = { resolve: resolve, reject: reject };
      self.ws.send(JSON.stringify({ id: id, method: method, params: params || {} }));
    });
  });
};
Cdp.prototype.eval = async function (expr, ms) {
  var self = this;
  var r = await this.ready.then(function () {
    return new Promise(function (resolve, reject) {
      var id = ++self.id; self.pending[id] = { resolve: resolve, reject: reject };
      self.ws.send(JSON.stringify({ id: id, method: 'Runtime.evaluate',
        params: { expression: expr, returnByValue: true, awaitPromise: true } }));
      setTimeout(function () { if (self.pending[id]) { delete self.pending[id]; reject(new Error('timeout')); } }, ms || 15000);
    });
  });
  return r && r.result ? r.result.value : undefined;
};

var results = [];
function ok(name, cond, extra) { results.push({ n: name, p: !!cond, x: extra == null ? '' : String(extra) }); }

(async function main() {
  var profile = path.join(os.tmpdir(), 'astrum_ux04_' + process.pid + '_' + Date.now());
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
      if (await cdp.eval('!!(window.__astrum && window.__astrum.openSheet)')) break;
      await sleep(200);
    }

    /* 1) 设置面板：角色、焦点进入、Tab 循环、Shift+Tab、Escape 返回 */
    var set1 = await cdp.eval(`(function(){
      var btn=document.getElementById('btnSettings');
      btn.focus(); window.__astrum.openSheet('settings');
      return 'ok';
    })()`);
    await sleep(120);
    var sheet = await cdp.eval(`(function(){
      var box=document.getElementById('settings');
      var f=Array.prototype.slice.call(box.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')).filter(function(n){return !!(n.offsetWidth||n.offsetHeight||n.getClientRects().length);});
      var inPanel=box.contains(document.activeElement);
      if(!f.length) return {inPanel:inPanel,role:box.getAttribute('role'),modal:box.getAttribute('aria-modal'),hidden:box.getAttribute('aria-hidden')};
      var first=f[0], last=f[f.length-1];
      last.focus();
      var ev1=new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true});
      document.dispatchEvent(ev1);
      var wrapForward=(document.activeElement===first);
      first.focus();
      var ev2=new KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true});
      document.dispatchEvent(ev2);
      var wrapBack=(document.activeElement===last);
      return {inPanel:inPanel,role:box.getAttribute('role'),modal:box.getAttribute('aria-modal'),hidden:box.getAttribute('aria-hidden'),
        wrapForward:wrapForward,wrapBack:wrapBack,n:f.length,firstId:first.id,lastTag:last.tagName};
    })()`);
    ok('设置面板带 dialog/aria-modal 且焦点进入', sheet && sheet.role === 'dialog' && sheet.modal === 'true' &&
      sheet.hidden === 'false' && sheet.inPanel === true, JSON.stringify(sheet));
    ok('设置面板 Tab 在首尾循环不逃逸', sheet && sheet.wrapForward === true && sheet.wrapBack === true, JSON.stringify(sheet));
    await cdp.eval("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); 'esc'");
    await sleep(120);
    var closed = await cdp.eval(`(function(){var b=document.getElementById('settings');return {activeId:document.activeElement?document.activeElement.id:'',hidden:b.getAttribute('aria-hidden'),on:b.classList.contains('on')};})()`);
    ok('Escape 关闭设置并把焦点还给触发按钮', closed && closed.on === false && closed.hidden === 'true' && closed.activeId === 'btnSettings', JSON.stringify(closed));

    /* 2) 触发元素被移除：焦点不丢到 body/隐藏节点 */
    await cdp.eval(`(function(){
      var t=document.createElement('button'); t.id='tmpTrigger'; t.textContent='tmp'; document.body.appendChild(t);
      t.focus(); window.__astrum.openSheet('drawer');
      return 'ok';
    })()`);
    await sleep(100);
    await cdp.eval("var t=document.getElementById('tmpTrigger'); if(t) t.remove(); document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); 'esc'");
    await sleep(120);
    var removed = await cdp.eval(`(function(){return {activeId:document.activeElement?document.activeElement.id:'',activeTag:document.activeElement?document.activeElement.tagName:'',visible:document.activeElement?!!(document.activeElement.offsetWidth||document.activeElement.offsetHeight):false};})()`);
    ok('触发元素已移除时焦点回退到可见控件', removed && removed.activeId === 'input' && removed.visible === true, JSON.stringify(removed));

    /* 3) 星图全屏：焦点进入、键盘平移/缩放、Escape 返回 */
    var view = await cdp.eval(`(async function(){
      var btn=document.getElementById('skyExpand');
      btn.focus(); btn.click();
      await new Promise(function(r){setTimeout(r,160);});
      var v=document.getElementById('viewer');
      var inViewer=v.contains(document.activeElement);
      var role=v.getAttribute('role'), modal=v.getAttribute('aria-modal');
      var before=document.getElementById('vwVal').textContent;
      var evAr=new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true});
      document.dispatchEvent(evAr);
      var evPlus=new KeyboardEvent('keydown',{key:'+',bubbles:true,cancelable:true});
      document.dispatchEvent(evPlus);
      var after=document.getElementById('vwVal').textContent;
      document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      await new Promise(function(r){setTimeout(r,80);});
      return {role:role,modal:modal,inViewer:inViewer,
        arrowPrevented:evAr.defaultPrevented,plusPrevented:evPlus.defaultPrevented,
        before:before,after:after,closed:!v.classList.contains('on'),returned:document.activeElement===btn,
        activeId:document.activeElement?document.activeElement.id:''};
    })()`, 10000);
    ok('星图全屏打开后角色与焦点进入正确', view && view.role === 'dialog' && view.modal === 'true' && view.inViewer === true, JSON.stringify(view));
    ok('星图方向键平移与 +/- 缩放生效', view && view.arrowPrevented === true && view.plusPrevented === true && view.before !== view.after,
      JSON.stringify({ before: view && view.before, after: view && view.after }));
    ok('星图 Escape 关闭并返回触发按钮', view && view.closed === true && view.returned === true, JSON.stringify(view));

    /* 4) 太阳系视图：焦点进入、Escape 返回 */
    var solar = await cdp.eval(`(async function(){
      var btn=document.getElementById('btnSolar');
      btn.focus(); btn.click();
      await new Promise(function(r){setTimeout(r,320);});
      var box=document.getElementById('solar');
      var inPanel=box.contains(document.activeElement);
      var role=box.getAttribute('role'), modal=box.getAttribute('aria-modal');
      document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      await new Promise(function(r){setTimeout(r,100);});
      return {inPanel:inPanel,role:role,modal:modal,closed:!box.classList.contains('on'),returned:document.activeElement===btn,
        activeId:document.activeElement?document.activeElement.id:''};
    })()`, 10000);
    ok('太阳系视图焦点进入并可 Escape 返回', solar && solar.inPanel === true && solar.role === 'dialog' &&
      solar.modal === 'true' && solar.closed === true && solar.returned === true, JSON.stringify(solar));

    /* 4b) 星图键盘作用域：焦点在输入框或浏览器组合键时不劫持 */
    var scope = await cdp.eval(`(async function(){
      var btn=document.getElementById('skyExpand');
      btn.focus(); btn.click();
      await new Promise(function(r){setTimeout(r,140);});
      var before=document.getElementById('vwVal').textContent;
      var inp=document.getElementById('input');
      inp.focus();
      var evInput=new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true});
      inp.dispatchEvent(evInput);
      var afterInput=document.getElementById('vwVal').textContent;
      var close=document.getElementById('vwClose');
      close.focus();
      var evCtrl=new KeyboardEvent('keydown',{key:'+',ctrlKey:true,bubbles:true,cancelable:true});
      close.dispatchEvent(evCtrl);
      var afterCtrl=document.getElementById('vwVal').textContent;
      document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
      await new Promise(function(r){setTimeout(r,80);});
      return {before:before,afterInput:afterInput,afterCtrl:afterCtrl,
        inputPrevented:evInput.defaultPrevented,ctrlPrevented:evCtrl.defaultPrevented,
        closed:!document.getElementById('viewer').classList.contains('on')};
    })()`, 10000);
    ok('星图快捷键不劫持输入框与浏览器组合键', scope && scope.before === scope.afterInput &&
      scope.before === scope.afterCtrl && scope.inputPrevented === false && scope.ctrlPrevented === false &&
      scope.closed === true, JSON.stringify(scope));

    /* 4c) 太阳系输入控件不被快捷键劫持 */
    var solarInput = await cdp.eval(`(async function(){
      var btn=document.getElementById('btnSolar');
      btn.focus(); btn.click();
      await new Promise(function(r){setTimeout(r,320);});
      var sel=document.getElementById('solarSpeed');
      sel.focus();
      var ev1=new KeyboardEvent('keydown',{key:'1',bubbles:true,cancelable:true});
      sel.dispatchEvent(ev1);
      var evArrow=new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true});
      sel.dispatchEvent(evArrow);
      document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
      await new Promise(function(r){setTimeout(r,100);});
      return {onePrevented:ev1.defaultPrevented,arrowPrevented:evArrow.defaultPrevented,
        closed:!document.getElementById('solar').classList.contains('on')};
    })()`, 10000);
    ok('太阳系快捷键不劫持 select/range 等输入控件', solarInput &&
      solarInput.onePrevented === false && solarInput.arrowPrevented === false && solarInput.closed === true,
      JSON.stringify(solarInput));

    /* 4d) 嵌套弹层：顶层焦点约束，逐层 Esc 返回下一层触发点，再回到原触发元素 */
    var nested = await cdp.eval(`(async function(){
      var btn=document.getElementById('btnSettings');
      btn.focus(); btn.click();
      await new Promise(function(r){setTimeout(r,140);});
      var settings=document.getElementById('settings');
      var trigger=document.getElementById('settingsClose') || settings.querySelector('button');
      trigger.focus();
      window.__astrum.openSheet('coord');
      await new Promise(function(r){setTimeout(r,100);});
      var coord=document.getElementById('coord');
      var inCoord=coord.contains(document.activeElement);
      var coordModal=coord.getAttribute('aria-modal');
      // 在 coord 内 Tab 循环：确保不跳到 settings 里的其他控件
      var f=Array.from(coord.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href]'));
      var last=f[f.length-1]; last.focus();
      var evTab=new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true});
      last.dispatchEvent(evTab);
      var stillCoord=coord.contains(document.activeElement);
      document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
      await new Promise(function(r){setTimeout(r,80);});
      var backToTrigger=document.activeElement===trigger && settings.classList.contains('on') && !coord.classList.contains('on');
      document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
      await new Promise(function(r){setTimeout(r,80);});
      return {inCoord:inCoord,coordModal:coordModal,stillCoord:stillCoord,
        backToTrigger:backToTrigger,settingsClosed:!settings.classList.contains('on'),
        returnedToBtn:document.activeElement===btn};
    })()`, 10000);
    ok('嵌套弹层只约束顶层焦点并逐层返回', nested && nested.inCoord === true && nested.coordModal === 'true' &&
      nested.stillCoord === true && nested.backToTrigger === true && nested.settingsClosed === true &&
      nested.returnedToBtn === true, JSON.stringify(nested));

    /* 4e) 非模态侧栏/观测台不伪装为模态 */
    var nonModal = await cdp.eval(`(async function(){
      var sb=document.getElementById('sidebar');
      var btnS=document.getElementById('btnSidebar');
      if(btnS) btnS.click();
      await new Promise(function(r){setTimeout(r,80);});
      var obs=document.getElementById('obsPanel');
      var btnO=document.getElementById('btnObs');
      if(btnO) btnO.click();
      await new Promise(function(r){setTimeout(r,80);});
      var out={sbRole:sb.getAttribute('role'),sbModal:sb.getAttribute('aria-modal'),
        obsRole:obs.getAttribute('role'),obsModal:obs.getAttribute('aria-modal')};
      sb.classList.remove('on'); obs.classList.remove('on');
      var scrim=document.getElementById('scrim'); if(scrim) scrim.classList.remove('on');
      return out;
    })()`, 10000);
    ok('非模态侧栏/观测台不具备 dialog/aria-modal', nonModal &&
      nonModal.sbModal == null && nonModal.obsModal == null &&
      nonModal.sbRole !== 'dialog' && nonModal.obsRole !== 'dialog', JSON.stringify(nonModal));

    /* 5) 窄屏与 200% 缩放等价视口：关键控件可达且无阻断横向溢出 */
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
    await sleep(150);
    var narrow = await cdp.eval(`(function(){
      var over=document.documentElement.scrollWidth>window.innerWidth+1;
      function vis(id){var e=document.getElementById(id);if(!e)return false;var r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.left>=0&&r.left<window.innerWidth;}
      var se=document.getElementById('btnSettings'); se.focus(); var scs=getComputedStyle(se); var sr=se.getBoundingClientRect();
      return {over:over,sw:document.documentElement.scrollWidth,iw:window.innerWidth,
        input:vis('input'),send:vis('send'),settings:vis('btnSettings'),attach:vis('btnAttach'),mode:vis('runModeLine'),
        focusRing:scs.outlineStyle!=='none' && parseFloat(scs.outlineWidth)>0,
        inViewport:sr.left>=0 && sr.right<=window.innerWidth+1};
    })()`);
    ok('390px 窄屏关键操作可达', narrow && !narrow.over && narrow.input && narrow.send && narrow.settings && narrow.attach && narrow.mode &&
      narrow.focusRing && narrow.inViewport, JSON.stringify(narrow));
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 640, height: 600, deviceScaleFactor: 1, mobile: false });
    await sleep(120);
    var zoom = await cdp.eval(`(function(){var ids=['input','send','btnSettings','btnAttach','runModeLine'];var vis={};ids.forEach(function(id){var e=document.getElementById(id);var r=e?e.getBoundingClientRect():null;vis[id]=!!r&&r.width>0&&r.height>0&&r.left>=0&&r.right<=window.innerWidth+1;});return {over:document.documentElement.scrollWidth>window.innerWidth+1,sw:document.documentElement.scrollWidth,iw:window.innerWidth,vis:vis};})()`);
    ok('200% 缩放等价视口无阻断横向溢出且关键控件可达', zoom && !zoom.over &&
      zoom.vis && Object.keys(zoom.vis).every(function(k){return zoom.vis[k];}), JSON.stringify(zoom));
    await cdp.send('Emulation.clearDeviceMetricsOverride');

    /* 6) 英文界面动态摘要与静态翻译 */
    var en = await cdp.eval(`(function(){
      window.I18N.set('en');
      window.__astrum.selectSource(window.__astrum.getSettings().sourceId);
      var line=document.getElementById('runModeLine');
      var dock=document.querySelector('.dock-note');
      return {mode:line?line.textContent:'',dock:dock?dock.textContent:''};
    })()`);
    ok('英文界面运行模式与 dock 说明已翻译', en && /Current configuration/.test(en.mode || '') && /parsed locally/i.test(en.dock || ''), JSON.stringify(en));
    await cdp.eval("window.I18N.set('zh'); 'ok'");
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
