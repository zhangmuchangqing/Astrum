/* ASTRUM · 答案章节渲染器 · 研究证据族
 *
 * 由 core/answer-sections.js 的注册表按 kind 分派；本文件只提供渲染函数，
 * 不取证、不调模型、不推进 TaskState、不写业务存储。
 */
(function (root) {
  'use strict';
  var R = root.AstroAnswerSections;
  if (!R) return;

  /* 置信度徽章：模块缺失时显示 "?" 占位，不影响章节渲染。 */
  function confidenceBadgeNode(s, c) {
    var B = root.AstroConfidenceBadge;
    if (B && typeof B.render === 'function') {
      try { var b = B.render(s, c); if (b) return b; } catch (e) { /* 回退占位 */ }
    }
    var fb = c.el('span', 'ev-badge ev-status ev-unknown', '?');
    fb.title = '置信度未知';
    if (typeof fb.setAttribute === 'function') fb.setAttribute('aria-label', '置信度未知');
    return fb;
  }

  function hasIntersectionObserver() {
    return typeof root.IntersectionObserver === 'function';
  }

  /* 证据条目的元信息、徽标与卡片拆分，避免单个渲染函数承担全部条件分支。 */
  function webMetaHtml(it, c) {
    var meta2 = [];
    if (it.sourceType) meta2.push(c.sourceTypeLabel[it.sourceType] || it.sourceType);
    if (it.host) meta2.push(it.host);
    if (it.date) meta2.push('发表 ' + String(it.date).slice(0, 10));
    if (it.sourceKind) meta2.push('类型 ' + it.sourceKind);
    if (it.relevanceStatus) meta2.push('切题 ' + it.relevanceStatus);
    return meta2.length ? '<div class="wm">' + c.esc(meta2.join(' · ')) + '</div>' : '';
  }

  function webBadgeHtml(it, c) {
    var badge = '';
    if (it.status === 'pending') badge = '<span class="ev-badge pending">' + c.esc(c.tn('待核验')) + '</span>';
    else if (it.status === 'supported') badge = '<span class="ev-badge ok">' + c.esc(c.tn('可溯源')) + '</span>';
    if (it.eligibleForConclusion === false) badge += '<span class="ev-badge weak">' + c.esc(c.tn('辅助证据 · 不参与结论')) + '</span>';
    if (it.flags && it.flags.length) {
      var fmap = { 'no-url': '无链接', 'no-date': '无时间', 'abstract-only': '仅摘要' };
      var ftxt = it.flags.map(function (f) { return fmap[f] || f; }).join('/');
      badge += '<span class="ev-badge weak">' + c.esc(ftxt) + '</span>';
    }
    return badge;
  }

  function webItemRow(it, c) {
    var row = c.el('div', 'web-item');
    var head = '<div class="wt">' + (it.id ? '<span class="ev-id">' + c.esc(it.id) + '</span> ' : '') +
      c.esc(it.title) + '</div>';
    var badge = webBadgeHtml(it, c);
    row.innerHTML = head + webMetaHtml(it, c) +
      '<div class="ws">' + c.esc(it.excerpt || it.snippet || '') + '</div>' +
      '<div class="wh">' + c.esc(it.host || '') + (it.url ? ' · 原文链接' : ' · 无原文链接') + '</div>' + badge;
    /* 论文类证据卡与论文列表共用动态国际化展示规则。
     * 译文只用于展示；Evidence ID、DOI、原文链接保持原样。 */
    var paperLike = it.sourceType === 'paper' || it.doi || (it.authors && it.authors.length);
    if (paperLike && c.contentI18n && typeof c.contentI18n.renderCard === 'function') {
      row.innerHTML = (it.id ? '<div class="wt"><span class="ev-id">' + c.esc(it.id) + '</span></div>' : '') + badge;
      row.appendChild(c.contentI18n.renderCard({
        originalTitle: it.title, originalAbstract: it.excerpt || it.snippet || '',
        authors: it.authors, date: it.date, doi: it.doi, arxivId: it.arxivId,
        url: it.url, source: it.host, version: it.version
      }, {
        variant: 'evidence',
        onAsk: function (p) {
          var ta = c.$('#input');
          if (!ta) return;
          ta.value = '核对「' + (p.originalTitle || p.title || '') + '」中的测量结果';
          ta.dispatchEvent(new Event('input'));
          ta.focus();
        }
      }));
    }
    if (it.url && !paperLike) {
      row.style.cursor = 'pointer';
      row.addEventListener('click', function () { c.openUrl(it.url); });
    }
    return row;
  }

  function renderWeb(s, c) {
    var wrap = c.el('div', 'sec sec-web');
    wrap.innerHTML = '<div class="sec-title">' + c.esc(s.title || '检索证据') +
      (s.degraded ? '<span class="st st-emerging">本地索引</span>' : '<span class="st st-established">联网检索</span>') + '</div>';
    var metaBits = [];
    if (s.provider) metaBits.push(s.provider);
    if (s.research && s.research.calls) metaBits.push('调用 ' + s.research.calls + ' 次');
    if (s.research && s.research.rounds) metaBits.push(s.research.rounds + ' 轮');
    if (s.research && s.research.stopReason) metaBits.push('停止：' + c.stopReasonLabel(s.research.stopReason));
    if (s.ms) metaBits.push(s.ms + ' ms');
    if (metaBits.length) wrap.appendChild(c.el('div', 'sec-note', c.esc(c.tn(metaBits.join(' · ')))));
    if (s.note) wrap.appendChild(c.el('div', 'sec-note', c.esc(c.tn(s.note))));

    var list = c.el('div', 'web-list');
    var items = s.items || [];
    var pageSize = 20;
    var shown = 0;
    var moreBtn = null;
    var sentinel = null;
    var observer = null;

    function appendChunk(n) {
      var end = Math.min(items.length, shown + n);
      var frag = (c.doc && typeof c.doc.createDocumentFragment === 'function') ? c.doc.createDocumentFragment() : null;
      var host = frag || list;
      for (; shown < end; shown++) host.appendChild(webItemRow(items[shown], c));
      if (frag) list.appendChild(frag);
    }
    function cleanupMore() {
      if (observer) { try { observer.disconnect(); } catch (e) { /* ignore */ } observer = null; }
      if (moreBtn && moreBtn.parentNode) moreBtn.parentNode.removeChild(moreBtn);
      if (sentinel && sentinel.parentNode) sentinel.parentNode.removeChild(sentinel);
      moreBtn = null;
      sentinel = null;
    }
    function loadMore() {
      appendChunk(pageSize);
      if (shown >= items.length) { cleanupMore(); return; }
      if (moreBtn) moreBtn.textContent = c.esc(c.T('显示更多（剩余 {0} 条）', items.length - shown));
      if (observer && sentinel) {
        try { observer.unobserve(sentinel); observer.observe(sentinel); } catch (e) { /* ignore */ }
      }
    }
    if (!hasIntersectionObserver() || items.length <= pageSize) {
      /* 老浏览器降级：无 IntersectionObserver 时一次性渲染全部条目 */
      appendChunk(items.length || pageSize);
    } else {
      appendChunk(pageSize);
      if (shown < items.length) {
        moreBtn = c.el('button', 'btn-ghost web-more', c.esc(c.T('显示更多（剩余 {0} 条）', items.length - shown)));
        moreBtn.type = 'button';
        moreBtn.addEventListener('click', loadMore);
        list.appendChild(moreBtn);
        sentinel = c.el('div', 'web-more-sentinel');
        if (sentinel.style) sentinel.style.height = '1px';
        list.appendChild(sentinel);
        try {
          observer = new root.IntersectionObserver(function (entries) {
            entries.forEach(function (en) { if (en && en.isIntersecting) loadMore(); });
          }, { root: null, rootMargin: '200px' });
          observer.observe(sentinel);
        } catch (e) { observer = null; }
      }
    }
    wrap.appendChild(list);
    return wrap;
  }

  function synTimeNode(s, c) {
    if (!(s.timeSpan && s.timeSpan.kinds)) return null;
    var tk = Object.keys(s.timeSpan.kinds);
    if (!tk.length) return null;
    var parts = tk.map(function (k) {
      var v = s.timeSpan.kinds[k];
      var lab = (s.timeSpanLabels && s.timeSpanLabels[k]) || k;
      return lab + ' ' + v.oldest + ' ~ ' + v.newest + '（' + v.count + ' 条）';
    });
    return c.el('div', 'syn-time', '时间范围：' + parts.join('；'));
  }

  function synPointRow(p, c) {
    var row = c.el('div', 'syn-point');
    var bits = [];
    if (p.sourceType) bits.push(c.sourceTypeLabel[p.sourceType] || p.sourceType);
    if (p.host) bits.push(p.host);
    if (p.date) bits.push((p.dateKind === 'released' ? '发布 ' : p.dateKind === 'edited' ? '编辑 ' : '发表 ') + String(p.date).slice(0, 10));
    if (p.version === 'preprint') bits.push('预印本');
    row.innerHTML =
      '<div class="sp-head"><span class="ev-id">' + c.esc(p.id) + '</span> ' +
      c.esc(String(p.title || '').slice(0, 90)) + '</div>' +
      (bits.length ? '<div class="sp-meta">' + c.esc(bits.join(' · ')) + '</div>' : '') +
      c.quoteBlock(p.quote) +
      (p.uncertainty ? '<div class="sp-unc">误差表述：' + c.esc(p.uncertainty) + '</div>' : '') +
      (p.status === 'pending' ? '<span class="ev-badge pending">' + c.esc(c.tn('待核验')) + '</span>' : '');
    if (p.url) {
      row.style.cursor = 'pointer';
      row.addEventListener('click', function () { c.openUrl(p.url); });
    }
    return row;
  }

  function synGroupBox(g, c) {
    var box = c.el('div', 'syn-group');
    box.appendChild(c.el('div', 'syn-ghead',
      c.tn(g.label + ' · ' + g.count + ' 条' + (g.supported ? ' · ' + g.supported + ' 条可溯源' : ''))));
    if (g.strictEmpty) {
      box.appendChild(c.el('div', 'syn-strict-empty',
        c.tn('严格证据门槛下，该方面只有待核验证据，未纳入关键摘录（可在「Scholar / 研读」中放宽门槛）。')));
    }
    (g.points || []).forEach(function (p) { box.appendChild(synPointRow(p, c)); });
    return box;
  }

  function renderSynthesis(s, c) {
    var wrap = c.el('div', 'sec sec-synthesis');
    wrap.innerHTML = '<div class="sec-title">证据概览' +
      (s.available ? '<span class="st st-established">已组织</span>'
        : '<span class="st st-emerging">无证据</span>') + '</div>';
    wrap.appendChild(c.el('div', 'syn-lead', c.esc(c.tn(s.lead || ''))));
    var tn = synTimeNode(s, c);
    if (tn) wrap.appendChild(tn);
    (s.groups || []).forEach(function (g) { wrap.appendChild(synGroupBox(g, c)); });
    if (s.gaps && s.gaps.length) {
      wrap.appendChild(c.el('div', 'syn-gap', '本轮未检索到证据的方面：' + s.gaps.join('、')));
    }
    if (s.limits && s.limits.length) {
      var ul = c.el('div', 'syn-limits');
      s.limits.forEach(function (t) { ul.appendChild(c.el('div', 'syn-limit', '· ' + c.tn(t))); });
      wrap.appendChild(ul);
    }
    return wrap;
  }

  function renderConflict(s, c) {
    var wrap = c.el('div', 'sec sec-conflict');
    wrap.innerHTML = '<div class="sec-title">' + c.esc(s.title || '来源之间的数值差异') +
      '<span class="st st-emerging">存在分歧</span></div>';
    if (s.note) wrap.appendChild(c.el('div', 'sec-note', c.esc(c.tn(s.note))));
    (s.items || []).forEach(function (cf) {
      var box = c.el('div', 'conflict-box');
      box.appendChild(c.el('div', 'cf-head',
        c.esc(cf.family) + ' · 最大差异 ' + cf.spread + '%'));
      var ul = c.el('div', 'cf-vals');
      (cf.values || []).forEach(function (v) {
        var li = c.el('div', 'cf-val');
        li.innerHTML = '<span class="cf-num">' + c.esc(v.raw) + '</span>' +
          '<span class="cf-src">' + c.esc((v.id ? v.id + ' ' : '') + (v.host || '')) + '</span>' +
          '<span class="cf-title">' + c.esc(String(v.title || '').slice(0, 60)) + '</span>';
        if (v.url) {
          li.style.cursor = 'pointer';
          li.addEventListener('click', function () { c.openUrl(v.url); });
        }
        ul.appendChild(li);
      });
      box.appendChild(ul);
      wrap.appendChild(box);
    });
    return wrap;
  }

  function renderCitation(s, c) {
    var wrap = c.el('div', 'sec sec-citation');
    var vlabel = { 'verified': '可溯源', 'partially-verified': '部分待核验', 'no-source-url': '缺少原文链接', 'no-evidence': '无检索证据' };
    var titleEl = c.el('div', 'sec-title');
    titleEl.innerHTML = c.esc(c.tn(s.title || '引用核验')) +
      '<span class="st ' + (s.verdict === 'verified' ? 'st-established' : 'st-emerging') + '">' +
      c.esc(c.tn(vlabel[s.verdict] || s.verdict)) + '</span>';
    if (s.verdict) titleEl.appendChild(confidenceBadgeNode({ verdict: s.verdict }, c));
    wrap.appendChild(titleEl);
    wrap.appendChild(c.el('div', 'cit-line',
      '共 ' + (s.total || 0) + ' 条证据 · ' + c.tn('可溯源') + ' ' + (s.supported || 0) +
      ' · ' + c.tn('待核验') + ' ' + (s.pending || 0)));
    var cdet = c.el('details', 'cit-det');
    cdet.appendChild(c.el('summary', '', '核验明细'));
    var grid = c.el('div', 'kv');
    [['证据总数', s.total], ['含原文链接', s.withUrl], ['含发表时间', s.withDate],
     ['可溯源', s.supported], ['待核验', s.pending]].forEach(function (p) {
      grid.appendChild(c.el('div', 'k', c.esc(c.tn(p[0]))));
      grid.appendChild(c.el('div', 'v', String(p[1] == null ? 0 : p[1])));
    });
    cdet.appendChild(grid);
    if (s.note) cdet.appendChild(c.el('div', 'sec-note', c.esc(c.tn(s.note))));
    if (s.unattested && s.unattested.length) {
      cdet.appendChild(c.el('div', 'sec-note',
        '本地知识库声明来源中，以下 ' + s.unattested.length + ' 项未在本轮检索出现（属正常：检索未覆盖不等于来源无效）：' +
        s.unattested.map(function (x) { return x.name; }).join('、')));
    }
    if (s.corroborated && s.corroborated.length) {
      cdet.appendChild(c.el('div', 'sec-note',
        '本轮检索印证了 ' + s.corroborated.length + ' 项本地来源：' +
        s.corroborated.map(function (x) { return x.name; }).join('、')));
    }
    wrap.appendChild(cdet);
    return wrap;
  }

  function renderEvidenceGate(s, c) {
    var wrap = c.el('div', 'sec sec-evidence-gate');
    var g0 = s.gate || {};
    var titleEl = c.el('div', 'sec-title');
    titleEl.innerHTML = c.esc(s.title || '证据充分性') +
      '<span class="st ' + (g0.status === 'VERIFIED' ? 'st-established' : 'st-emerging') + '">' +
      c.esc(c.tn(g0.status || '未评估')) + '</span>';
    if (g0.status) titleEl.appendChild(confidenceBadgeNode({ evidenceStatus: g0.status }, c));
    wrap.appendChild(titleEl);
    var gt = c.el('div', 'kv kv-meta');
    [['合格证据', g0.validEvidenceCount], ['辅助证据', g0.auxiliaryEvidenceCount],
     ['无法确认', g0.unknownEvidenceCount], ['已排除', g0.offTopicEvidenceCount],
     ['来源独立性', g0.sourceDiversity], ['覆盖范围', g0.evidenceCoverage]].forEach(function (p) {
      gt.appendChild(c.el('div', 'k', c.esc(p[0])));
      gt.appendChild(c.el('div', 'v', String(p[1] == null ? 0 : p[1])));
    });
    wrap.appendChild(gt);
    (g0.reasons || []).forEach(function (r) { wrap.appendChild(c.el('div', 'sec-note', c.esc(c.tn(r)))); });
    return wrap;
  }

  function renderEvidenceDiagnostic(s, c) {
    var wrap = c.el('div', 'sec sec-evidence-diagnostic');
    wrap.innerHTML = '<div class="sec-title">' + c.esc(s.title || '来源诊断') +
      (s.evidenceStatus ? '<span class="st st-emerging">' + c.esc(c.tn(s.evidenceStatus)) + '</span>' : '') + '</div>';
    if (s.note) wrap.appendChild(c.el('div', 'sec-note', c.esc(c.tn(s.note))));
    var dbox = c.el('div', 'rows');
    (s.excluded || []).forEach(function (x) {
      var row = c.el('div', 'row-item');
      row.innerHTML = '<div class="top"><span class="n">' + c.esc(x.title || '未命名来源') +
        '</span><span class="mt">' + c.esc((x.sourceKind || 'unknown') + ' · 已排除') + '</span></div>' +
        '<div class="tx">' + c.esc(c.tn(x.reason || '')) + '</div>';
      dbox.appendChild(row);
    });
    (s.unknown || []).forEach(function (x) {
      var row = c.el('div', 'row-item');
      row.innerHTML = '<div class="top"><span class="n">' + c.esc(x.title || '未命名来源') +
        '</span><span class="mt">' + c.esc((x.sourceKind || 'unknown') + ' · unknown') + '</span></div>' +
        '<div class="tx">' + c.esc(c.tn(x.reason || '')) + '</div>';
      dbox.appendChild(row);
    });
    wrap.appendChild(dbox);
    return wrap;
  }

  function renderSourceStatus(s, c) {
    var wrap = c.el('div', 'sec sec-source-status');
    wrap.innerHTML = '<div class="sec-title">' + c.esc(s.title || '来源可用性') + '</div>';
    var stbox = c.el('div', 'kv kv-meta');
    (s.providers || []).forEach(function (p) {
      var av = p.availability || p.state || 'UNKNOWN';
      var row = c.el('div', 'rv-row' + (av === 'AVAILABLE' ? '' : ' bad'));
      row.innerHTML = '<span class="ic">' + (av === 'AVAILABLE' ? '✓' : '!') + '</span>' +
        '<span class="k">' + c.esc(p.name || p.id) + '</span>' +
        '<span class="v">' + c.esc(av) + (p.contributed ? ' · 已采用' : '') +
        (p.msg ? ' · ' + c.esc(c.tn(p.msg)) : '') + '</span>';
      stbox.appendChild(row);
    });
    wrap.appendChild(stbox);
    return wrap;
  }

  R.register('web', renderWeb);
  R.register('synthesis', renderSynthesis);
  R.register('conflict', renderConflict);
  R.register('citation', renderCitation);
  R.register('evidence-gate', renderEvidenceGate);
  R.register('evidence-diagnostic', renderEvidenceDiagnostic);
  R.register('source-status', renderSourceStatus);
})(typeof window !== 'undefined' ? window : globalThis);
