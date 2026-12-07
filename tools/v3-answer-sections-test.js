/* ASTRUM · V3 答案章节渲染注册表离线测试
 *
 * 覆盖：
 *  - 28 个 kind 全部注册（注册表与三个族文件分别加载）；
 *  - 每个渲染器用最小 fixture 渲染不抛错；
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
  this._listeners = {};
}
Node.prototype.appendChild = function (n) { this.children.push(n); return n; };
Node.prototype.setAttribute = function (k, v) { this.attrs[k] = v; };
Node.prototype.getAttribute = function (k) { return this.attrs[k] == null ? null : this.attrs[k]; };
Node.prototype.addEventListener = function (k, fn) { (this._listeners[k] = this._listeners[k] || []).push(fn); };
Node.prototype.querySelector = function (sel) {
  var want = String(sel || '').replace(/^\./, '');
  var hit = null;
  (function walk(n) {
    if (hit || !n) return;
    if (String(n.className || '').split(/\s+/).indexOf(want) >= 0) { hit = n; return; }
    (n.children || []).forEach(walk);
  })(this);
  if (hit) return hit;
  /* 假 DOM 不解析 innerHTML；若标记里声明了该 class，返回占位节点供追加。 */
  if (new RegExp('class="[^"]*' + want + '[^"]*"').test(String(this.innerHTML || ''))) return new Node('div');
  return null;
};

global.window = global;
global.document = { createElement: function (t) { return new Node(t); } };
require(path.join(ROOT, 'core/answer-sections.js'));
require(path.join(ROOT, 'core/answer-sections-local.js'));
require(path.join(ROOT, 'core/answer-sections-research.js'));
require(path.join(ROOT, 'core/answer-sections-interactive.js'));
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

var ALL = ['verdict', 'analysis', 'sources', 'evidence', 'gap', 'gearfit', 'query', 'system',
  'review', 'model', 'compare', 'consensus', 'observe', 'rank', 'list', 'custom', 'boundary',
  'visual', 'mapref', 'synthesis', 'web', 'source-status', 'evidence-gate',
  'evidence-diagnostic', 'conflict', 'citation', 'attach', 'followup'];

ok('模块已加载', !!AS && typeof AS.render === 'function');
ok('注册表由族文件补齐 28 个 kind', AS.kinds().length === 28, 'n=' + AS.kinds().length);
ALL.forEach(function (k) { ok('已注册 ' + k, AS.has(k)); });

var base = {
  title: 'T', text: 'x', note: 'n', head: 'H', sub: 'S', level: 'moderate', verified: '2025-10',
  mode: 'A', label: 'L', ra: 1, dec: 2, available: true, lead: 'l',
  items: [{
    k: 'a', v: 'b', name: 'n', meta: 'm', rank: 1, text: 't', id: 'E1', title: 't', host: 'h',
    date: '2025-01-01', url: 'https://e', sourceType: 'paper', status: 'pending', flags: ['no-url'],
    eligibleForConclusion: false, authors: [], doi: '10.1/x', arxivId: '1234', version: 'preprint',
    excerpt: 'e', label: 'l', detail: 'd'
  }],
  paragraphs: [{ text: 'p', role: 'limitation' }],
  checks: [{ ok: true, k: 'k', v: 'v' }], evidence: [{ k: 'a', v: 'b' }],
  evidenceGate: {
    status: 'VERIFIED', validEvidenceCount: 1, auxiliaryEvidenceCount: 0,
    unknownEvidenceCount: 0, offTopicEvidenceCount: 0, reasons: ['r'], missingSources: ['s']
  },
  logicalConsistency: 'PASS', evidenceStatus: 'VERIFIED', passed: true,
  source: { dot: '#000', sigil: 'S', name: 'n', vendor: 'v' }, latency: 10, fallback: false,
  agent: { color: '#000', sigil: 'S', name: 'n', cn: 'c', role: 'r' },
  visual: { type: 'moon', payload: { caption: 'c' } },
  groups: [{
    label: 'g', count: 1, supported: 1,
    points: [{
      id: 'E1', title: 't', sourceType: 'paper', host: 'h', date: '2025-01-01',
      dateKind: 'released', version: 'preprint', quote: 'q', uncertainty: 'u',
      status: 'pending', url: 'https://e'
    }]
  }],
  timeSpan: { kinds: { paper: { oldest: '2020', newest: '2025', count: 1 } } },
  timeSpanLabels: { paper: '论文' },
  fit: {
    verdict: { tone: 'ok', label: 'l' }, gear: { name: 'g' }, fov: { w: 1, h: 1 },
    targetSizeArcmin: 10, ratio: 1, ratioShort: 1, pixelScale: 1,
    sampleIdeal: 1, sampleVerdict: 'v', limitingMag: 1, exposure: 1, bortle: 1,
    checks: [{ ok: true, name: 'n', detail: 'd' }]
  },
  query: {
    coord: { epoch: 'J2000', ra: '1h', dec: '+1' },
    queries: [{ title: 't', sql: 'select 1', endpoint: { name: 'n', url: 'https://x', hint: 'h' } }],
    links: [{ label: 'l', url: 'https://x' }]
  },
  gaps: ['g'], limits: ['l'], provider: 'p',
  research: { calls: 1, rounds: 1, stopReason: 'x' }, ms: 1
};
var ctx = makeCtx();
ALL.forEach(function (kind) {
  AS.resetDiagnostics();
  var n = AS.render(Object.assign({ kind: kind }, base), ctx);
  var diag = AS.diagnostics();
  ok('最小 fixture 渲染 ' + kind, !!n && diag.errors.length === 0,
    diag.errors.length ? diag.errors[0].message : n.className);
});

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
