/* ASTRUM · V3 答案章节渲染注册表离线测试
 *
 * 覆盖：
 *  - 主要 kind 已注册；
 *  - 未知 kind 不抛错、可定位；
 *  - 渲染器异常被隔离并记录，不整条答案崩溃；
 *  - 新增 kind 通过 register 接入；
 *  - 恶意字符串经过 esc 不变成可执行标记；
 *  - visual 保留 _canvas 兼容约定。
 *
 * 用法：node tools/v3-answer-sections-test.js
 */
'use strict';
var path = require('path');
var ROOT = path.resolve(__dirname, '..');
var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}

function Node(tag) {
  this.tagName = tag;
  this.children = [];
  this.attrs = {};
  this.style = {};
  this.innerHTML = '';
  this.textContent = '';
  this.className = '';
}
Node.prototype.appendChild = function (n) { this.children.push(n); return n; };
Node.prototype.setAttribute = function (k, v) { this.attrs[k] = v; };
Node.prototype.addEventListener = function () { };
Node.prototype.querySelector = function () { return null; };

global.window = global;
global.document = { createElement: function (t) { return new Node(t); } };
require(path.join(ROOT, 'core/answer-sections.js'));
var AS = global.AstroAnswerSections;

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function makeCtx(over) {
  var ctx = {
    el: function (t, c, h) {
      var n = new Node(t);
      if (c) n.className = c;
      if (h !== undefined) n.innerHTML = h;
      return n;
    },
    esc: esc,
    tn: function (x) { return x; },
    L: function (x) { return x; },
    T: function (s) { return s; },
    pad: function (n) { return n < 10 ? '0' + n : '' + n; },
    statusLabel: function (s) { return s; },
    quoteBlock: function (t) { return '<q>' + esc(t) + '</q>'; },
    stopReasonLabel: function (r) { return r; },
    sourceTypeLabel: {},
    mode: 'A', tier: 'fact',
    copyText: function () { }, ask: function () { }, openViewerAt: function () { },
    $: function () { return null; }, openUrl: function () { },
    contentI18n: null, knowledgeSources: null, doc: global.document
  };
  Object.keys(over || {}).forEach(function (k) { ctx[k] = over[k]; });
  return ctx;
}

ok('模块已加载', !!AS && typeof AS.render === 'function');
['verdict', 'analysis', 'evidence', 'sources', 'review', 'web', 'citation', 'source-status',
 'evidence-gate', 'evidence-diagnostic', 'conflict', 'visual', 'followup', 'attach'].forEach(function (k) {
  ok('已注册 ' + k, AS.has(k));
});

var ctx = makeCtx();
var v = AS.render({ kind: 'verdict', head: '<img src=x onerror=alert(1)>' }, ctx);
ok('verdict 渲染为节点', !!v && v.className.indexOf('sec-verdict') >= 0);
ok('恶意字符串被转义', v.innerHTML.indexOf('<img') < 0 && v.innerHTML.indexOf('&lt;img') >= 0, v.innerHTML);

AS.resetDiagnostics();
var unk = AS.render({ kind: 'no-such-kind', x: 1 }, ctx);
ok('未知 kind 返回空容器', !!unk && unk.className === 'sec');
ok('未知 kind 可定位', unk.attrs['data-unknown-kind'] === 'no-such-kind');
ok('未知 kind 记录诊断', AS.diagnostics().unknownKinds.indexOf('no-such-kind') >= 0);

AS.register('explode', function () { throw new Error('boom'); });
AS.resetDiagnostics();
var bad = AS.render({ kind: 'explode' }, ctx);
ok('渲染异常不抛出', !!bad && bad.attrs['data-section-error'] === 'explode');
ok('渲染异常记录诊断', AS.diagnostics().errors.length === 1 && /boom/.test(AS.diagnostics().errors[0].message));

AS.register('toy', function (s, c) {
  var w = c.el('div', 'sec toy');
  w.innerHTML = c.esc(String(s.text || ''));
  return w;
});
var toy = AS.render({ kind: 'toy', text: '<b>x</b>' }, ctx);
ok('新增 kind 无需改中央分派', toy.className.indexOf('toy') >= 0 && toy.innerHTML === '&lt;b&gt;x&lt;/b&gt;', toy.innerHTML);

var viz = AS.render({
  kind: 'visual', title: 'V',
  visual: { type: 'moon', payload: { caption: 'c' } }
}, ctx);
ok('visual 保留 _canvas 兼容约定', !!viz._canvas && viz._canvas.type === 'moon');

console.log('\nRESULT ' + pass + '/' + (pass + fail));
process.exitCode = fail ? 1 : 0;
