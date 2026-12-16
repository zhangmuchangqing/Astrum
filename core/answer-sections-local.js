/* ASTRUM · 答案章节渲染器 · 本地答案族
 *
 * 由 core/answer-sections.js 的注册表按 kind 分派；本文件只提供渲染函数，
 * 不取证、不调模型、不推进 TaskState、不写业务存储。
 */
(function (root) {
  'use strict';
  var R = root.AstroAnswerSections;
  if (!R) return;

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

  function renderVerdict(s, c) {
    var wrap = c.el('div', 'sec');
    var highlight = c.mode === 'C' || c.mode === 'D' || c.mode === 'E';
    wrap.className = 'sec sec-verdict' + (highlight ? ' answer-summary' : ' answer-lead') +
      (c.tier === 'unknown' ? ' quiet' : '');
    wrap.innerHTML = '<p class="head">' + c.esc(s.head) + '</p>' + (s.sub ? '<p class="sub">' + c.esc(s.sub) + '</p>' : '');
    return wrap;
  }

  function renderAnalysis(s, c) {
    var wrap = c.el('div', 'sec sec-analysis');
    var abox = c.el('div', 'analysis-body');
    (s.paragraphs || []).forEach(function (p) {
      var line = c.el('p', 'analysis-p' + (p.role === 'limitation' ? ' limit' : ''));
      line.textContent = String(p.text || '');
      abox.appendChild(line);
    });
    wrap.appendChild(abox);
    return wrap;
  }

  function renderSources(s, c) {
    var wrap = c.el('div', 'sec sec-sources');
    wrap.innerHTML = '<div class="sec-title">' + c.esc(c.tn(s.title || '知识来源与执行状态')) + '</div>';
    var srows = c.el('div', 'src-rows');
    (s.items || []).forEach(function (it) {
      var row = c.el('div', 'src-row src-' + c.esc(it.status || ''));
      var k = c.el('div', 'src-k', c.tn(it.label));
      var st = c.el('div', 'src-st', c.tn((c.knowledgeSources && c.knowledgeSources.STATUS_LABEL[it.status]) || it.status));
      var d = c.el('div', 'src-d', c.tn(it.detail || ''));
      row.appendChild(k); row.appendChild(st); row.appendChild(d);
      srows.appendChild(row);
    });
    wrap.appendChild(srows);
    return wrap;
  }

  function renderEvidence(s, c) {
    var wrap = c.el('div', 'sec');
    var titleEl = c.el('div', 'sec-title');
    titleEl.innerHTML = c.esc(s.title || '依据') +
      (s.status ? '<span class="st st-' + s.status + '">' + c.statusLabel(s.status) + '</span>' : '');
    if (s.evidenceStatus || s.evidenceGate) titleEl.appendChild(confidenceBadgeNode(s, c));
    wrap.appendChild(titleEl);
    var dataItems = [], metaItems = [];
    (s.items || []).forEach(function (it) {
      (/[0-9]/.test(String(it.value)) ? dataItems : metaItems).push(it);
    });
    function fillKv(box, list) {
      list.forEach(function (it) {
        box.appendChild(c.el('div', 'k', c.esc(it.label)));
        box.appendChild(c.el('div', 'v', c.esc(it.value)));
      });
      return box;
    }
    if (dataItems.length) {
      wrap.appendChild(fillKv(c.el('div', 'kv kv-data'), dataItems.slice(0, 5)));
      if (dataItems.length > 5) {
        var moreD = c.el('details', 'kv-more');
        moreD.appendChild(c.el('summary', '', '另外 ' + (dataItems.length - 5) + ' 项数据'));
        moreD.appendChild(fillKv(c.el('div', 'kv kv-data'), dataItems.slice(5)));
        wrap.appendChild(moreD);
      }
    }
    if (metaItems.length) {
      wrap.appendChild(fillKv(c.el('div', 'kv kv-meta'), metaItems));
    }
    if (s.para) {
      var p = c.el('div', 'para');
      p.innerHTML = '<span class="tag">' + (s.register === 'pro' ? 'pro · 专业表述' : 'pop · 科普表述') + '</span>' + c.esc(s.para);
      wrap.appendChild(p);
    }
    if (s.sources && s.sources.length) {
      wrap.appendChild(c.el('div', 'sec-note', '来源：' + s.sources.map(function (x) { return c.esc(x.n); }).join(' · ') +
        ((s.citeIds && s.citeIds.length) ? ' · 引用 ' + s.citeIds.join('、') : '') +
        '（本地知识库 · 未核验，不能替代外部文献）'));
    }
    return wrap;
  }

  function renderConsensus(s, c) {
    var wrap = c.el('div', 'sec');
    var box = c.el('div', 'consensus');
    box.setAttribute('data-level', s.level);
    box.innerHTML = '<div class="head"><span class="lbl">共识等级</span><span class="st st-' + s.level + '">' +
      c.statusLabel(s.level) + '</span><span class="lbl" style="margin-left:auto">核验 ' + c.esc(s.verified || '2026-10') + '</span></div>';
    if (s.evidence && s.evidence.length) {
      var ul = c.el('ul', 'evi');
      s.evidence.forEach(function (e) { ul.appendChild(c.el('li', '', c.esc(e))); });
      box.appendChild(ul);
    }
    if (s.open) box.appendChild(c.el('div', 'open', '<b>仍需回答的问题</b>' + c.esc(s.open)));
    wrap.appendChild(box);
    return wrap;
  }

  function renderObserve(s, c) {
    var wrap = c.el('div', 'sec');
    wrap.innerHTML = '<div class="sec-title">' + c.esc(s.title || '观测建议') + '</div>';
    var box = c.el('div', 'obs');
    (s.items || []).forEach(function (it) {
      var row = c.el('div', 'obs-row');
      row.innerHTML = '<div class="k">' + c.esc(it.k) + '</div><div class="v">' + c.esc(it.v) + '</div>';
      box.appendChild(row);
    });
    wrap.appendChild(box);
    if (s.provider) {
      wrap.appendChild(c.el('div', 'sec-note', c.tn('来源：' + s.provider + ' · 耗时 ' + (s.ms || 0) + ' ms · 点击条目查看原文')));
    }
    if (s.note) wrap.appendChild(c.el('div', 'sec-note', c.esc(c.tn(s.note))));
    return wrap;
  }

  function renderRank(s, c) {
    var wrap = c.el('div', 'sec');
    wrap.innerHTML = '<div class="sec-title">' + c.esc(s.title || '排序') + '</div>';
    var rk = c.el('div', 'rank');
    (s.items || []).forEach(function (it) {
      var row = c.el('div', 'rank-row');
      row.innerHTML = '<span class="no">' + c.pad(it.rank) + '</span><span class="nm">' + c.esc(it.name) +
        '</span><span class="mt">' + c.esc(it.meta) + '</span>';
      rk.appendChild(row);
    });
    wrap.appendChild(rk);
    return wrap;
  }

  function renderList(s, c) {
    var wrap = c.el('div', 'sec');
    wrap.innerHTML = '<div class="sec-title">' + c.esc(s.title || '') + '</div>';
    var rows = c.el('div', 'rows');
    (s.items || []).forEach(function (it) {
      var row = c.el('div', 'row-item');
      row.innerHTML = '<div class="top"><span class="n">' + c.esc(it.name) + '</span><span class="mt">' +
        c.esc(it.meta || '') + '</span></div>' + (it.text ? '<div class="tx">' + c.esc(it.text) + '</div>' : '');
      rows.appendChild(row);
    });
    wrap.appendChild(rows);
    if (s.note) wrap.appendChild(c.el('div', 'sec-note', c.esc(c.tn(s.note))));
    return wrap;
  }

  function renderCustom(s, c) {
    var wrap = c.el('div', 'sec');
    var cn = c.el('div', 'custom-note');
    cn.innerHTML = '<div class="who"><span class="sg" style="color:' + c.esc(s.agent.color) + '">' + c.esc(s.agent.sigil) +
      '</span><span class="nm2">' + c.esc(s.agent.name) + (s.agent.cn ? ' / ' + c.esc(s.agent.cn) : '') +
      '</span><span class="rl">' + c.esc(s.agent.role || '') + '</span></div><div class="bd">' + c.esc(s.text) + '</div>';
    wrap.appendChild(cn);
    return wrap;
  }

  function renderBoundary(s, c) {
    var wrap = c.el('div', 'sec');
    wrap.innerHTML = '<div class="boundary"><span class="lbl">' +
      (s.mode === 'uncertain' ? c.L('需要注意') : c.L('阅读提示')) + '</span>' + c.esc(s.text) + '</div>';
    return wrap;
  }

  R.register('verdict', renderVerdict);
  R.register('analysis', renderAnalysis);
  R.register('sources', renderSources);
  R.register('evidence', renderEvidence);
  R.register('consensus', renderConsensus);
  R.register('observe', renderObserve);
  R.register('rank', renderRank);
  R.register('list', renderList);
  R.register('custom', renderCustom);
  R.register('boundary', renderBoundary);
})(typeof window !== 'undefined' ? window : globalThis);
