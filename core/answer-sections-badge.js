/* ASTRUM · 答案置信度徽章（仅展示，不改变数据）
 * 用途：在 review / citation / evidence-gate 等章节旁显示可信度标记。
 * 缺失本模块时，调用方渲染 "?" 占位，不影响页面功能。 */
(function (root) {
  'use strict';

  var LABELS = {
    'VERIFIED': '已验证',
    'verified': '已验证',
    'PARTIAL': '部分待核验',
    'PARTIALLY_VERIFIED': '部分待核验',
    'partially-verified': '部分待核验',
    'EVIDENCE_INSUFFICIENT': '证据不足',
    'UNVERIFIED': '未核验',
    'no-evidence': '无检索证据',
    'no-source-url': '缺少原文链接'
  };

  var COLORS = {
    'VERIFIED': '#2e7d32',
    'verified': '#2e7d32',
    'PARTIAL': '#f57c00',
    'PARTIALLY_VERIFIED': '#f57c00',
    'partially-verified': '#f57c00',
    'EVIDENCE_INSUFFICIENT': '#c62828',
    'UNVERIFIED': '#757575',
    'no-evidence': '#757575',
    'no-source-url': '#757575'
  };

  /* 状态提取：兼容章节对象、evidenceGate 对象与直接传入的状态字符串 */
  function statusOf(s) {
    if (typeof s === 'string') return s;
    if (!s || typeof s !== 'object') return 'unknown';
    if (s.evidenceStatus) return String(s.evidenceStatus);
    if (s.evidenceGate && s.evidenceGate.status) return String(s.evidenceGate.status);
    if (s.gate && s.gate.status) return String(s.gate.status);
    if (s.verdict) return String(s.verdict);
    if (s.status) return String(s.status);
    return 'unknown';
  }

  function renderBadge(s, c) {
    var status = statusOf(s);
    var label = LABELS[status] || status;
    var color = COLORS[status] || '#757575';
    var badge = (c && typeof c.el === 'function') ? c.el('span', 'ev-badge ev-status', '●') : null;
    if (!badge && root.document && typeof root.document.createElement === 'function') {
      badge = root.document.createElement('span');
      badge.className = 'ev-badge ev-status';
      badge.textContent = '●';
    }
    if (!badge) return null;
    if (badge.style) badge.style.color = color;
    badge.title = label + '（' + status + '）';
    if (typeof badge.setAttribute === 'function') {
      badge.setAttribute('aria-label', label);
      badge.setAttribute('data-status', status);
    }
    return badge;
  }

  root.AstroConfidenceBadge = {
    render: renderBadge,
    statusOf: statusOf,
    labels: LABELS,
    colors: COLORS
  };

  /* 注册为答案章节渲染器；缺少注册表时静默跳过（静态导入/单测场景） */
  var R = root.AstroAnswerSections;
  if (R && typeof R.register === 'function') {
    R.register('confidence-badge', function (s, c) {
      var badge = renderBadge(s, c);
      if (badge) return badge;
      return c.el('span', 'ev-badge ev-status ev-unknown', '?');
    });
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
