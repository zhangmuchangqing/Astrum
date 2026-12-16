/* ASTRUM · 置信度徽章离线测试（任务 3）
 *
 * 覆盖：
 *  - confidence-badge 章节渲染器已注册；
 *  - VERIFIED / PARTIAL / EVIDENCE_INSUFFICIENT / UNVERIFIED 等状态的文案、颜色与 aria-label；
 *  - review 章节渲染包含徽章节点，evidenceGate 状态可回退提取；
 *  - AstroConfidenceBadge 缺失时降级为 "?" 且不抛错。
 *
 * 用法：node tools/badge-test.js
 */
'use strict';
var path = require('path');
var ROOT = path.resolve(__dirname, '..');

function Node(tag) {
  this.tagName = tag;
  this.children = [];
  this.attrs = {};
  this.style = {};
  this.innerHTML = '';
  this.textContent = '';
  this.className = '';
  this.title = '';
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
  if (new RegExp('class="[^"]*' + want + '[^"]*"').test(String(this.innerHTML || ''))) return new Node('div');
  return null;
};
Node.prototype.findByClass = function (cls) {
  var hit = null;
  (function walk(n) {
    if (hit || !n) return;
    if (String(n.className || '').split(/\s+/).indexOf(cls) >= 0) { hit = n; return; }
    (n.children || []).forEach(walk);
  })(this);
  return hit;
};

global.window = global;
global.document = { createElement: function (t) { return new Node(t); } };

require(path.join(ROOT, 'core/answer-sections.js'));
require(path.join(ROOT, 'core/answer-sections-badge.js'));
require(path.join(ROOT, 'core/answer-sections-local.js'));
require(path.join(ROOT, 'core/answer-sections-research.js'));
require(path.join(ROOT, 'core/answer-sections-interactive.js'));
var AS = global.AstroAnswerSections;
var B = global.AstroConfidenceBadge;

var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function makeCtx() {
  return {
    el: function (t, c, h) {
      var n = new Node(t);
      if (c) n.className = c;
      if (h !== undefined) n.innerHTML = h;
      return n;
    },
    esc: esc, tn: function (x) { return x; }, L: function (x) { return x; }, T: function (s) { return s; },
    pad: function (n) { return n < 10 ? '0' + n : '' + n; },
    statusLabel: function (s) { return s; }, quoteBlock: function (t) { return '<q>' + esc(t) + '</q>'; },
    stopReasonLabel: function (r) { return r; }, sourceTypeLabel: {},
    mode: 'A', tier: 'fact',
    copyText: function () { }, ask: function () { }, openViewerAt: function () { },
    $: function () { return null; }, openUrl: function () { },
    contentI18n: null, knowledgeSources: null, doc: global.document
  };
}

ok('AstroConfidenceBadge 已加载', !!B && typeof B.render === 'function');
ok('confidence-badge 已注册', AS.has('confidence-badge'));

var ctx = makeCtx();
var verified = B.render({ evidenceStatus: 'VERIFIED' }, ctx);
ok('VERIFIED 徽章颜色与文案', verified.style.color === '#2e7d32' &&
  verified.title.indexOf('已验证') >= 0 && verified.getAttribute('aria-label') === '已验证',
  verified.title);
var partial = B.render({ evidenceGate: { status: 'PARTIAL' } }, ctx);
ok('evidenceGate PARTIAL 回退提取', partial.style.color === '#f57c00' && partial.title.indexOf('部分待核验') >= 0, partial.title);
var insufficient = B.render({ evidenceStatus: 'EVIDENCE_INSUFFICIENT' }, ctx);
ok('EVIDENCE_INSUFFICIENT 徽章', insufficient.style.color === '#c62828' && insufficient.title.indexOf('证据不足') >= 0);
var unverified = B.render('UNVERIFIED', ctx);
ok('字符串状态输入', unverified.style.color === '#757575' && unverified.title.indexOf('未核验') >= 0);
var unknown = B.render({}, ctx);
ok('缺失状态回退 unknown 且颜色可读', unknown.style.color === '#757575' && /unknown/.test(unknown.title), unknown.title);
ok('statusOf 支持 verdict/status', B.statusOf({ verdict: 'verified' }) === 'verified' && B.statusOf({ status: 'no-evidence' }) === 'no-evidence');

var reviewNode = AS.render({
  kind: 'review', title: '评审结论', checks: [{ ok: true, k: '逻辑', v: '通过' }],
  evidenceGate: { status: 'VERIFIED', validEvidenceCount: 1, reasons: [], missingSources: [] },
  evidenceStatus: 'VERIFIED', logicalConsistency: 'PASS', passed: true
}, ctx);
var badgeNode = reviewNode.findByClass('ev-status');
ok('review 章节包含置信度徽章', !!badgeNode && badgeNode.title.indexOf('已验证') >= 0,
  badgeNode ? badgeNode.title : 'none');
ok('review 章节保留 review-fold 与 review 内容', !!reviewNode.findByClass('review-fold') && !!reviewNode.findByClass('review'));

/* 模块缺失降级 */
var saved = global.AstroConfidenceBadge;
global.AstroConfidenceBadge = null;
var fb = AS.render({ kind: 'review', title: '评审', checks: [], evidenceStatus: 'VERIFIED', passed: true }, ctx);
var fbBadge = fb.findByClass('ev-unknown');
ok('模块缺失时降级显示 ?', !!fbBadge && fbBadge.innerHTML === '?' && fbBadge.title === '置信度未知',
  fbBadge ? fbBadge.title : 'none');
global.AstroConfidenceBadge = saved;

/* citation 章节徽章 */
var citCtx = makeCtx();
var cit = AS.render({ kind: 'citation', verdict: 'verified', title: '引用核验', total: 1, supported: 1, pending: 0 }, citCtx);
var citBadge = cit.findByClass('ev-status');
ok('citation 章节包含置信度徽章', !!citBadge && citBadge.title.indexOf('已验证') >= 0,
  citBadge ? citBadge.title : 'none');

console.log('\nRESULT ' + pass + '/' + (pass + fail));
process.exitCode = fail ? 1 : 0;
