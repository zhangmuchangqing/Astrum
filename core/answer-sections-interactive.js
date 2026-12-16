/* ASTRUM · 答案章节渲染器 · 交互与工具族
 *
 * 由 core/answer-sections.js 的注册表按 kind 分派；本文件只提供渲染函数，
 * 不取证、不调模型、不推进 TaskState、不写业务存储。
 */
(function (root) {
  'use strict';
  var R = root.AstroAnswerSections;
  if (!R) return;

  function renderVisual(s, c) {
    var wrap = c.el('div', 'sec');
    wrap.innerHTML = '<div class="sec-title">' + c.esc(s.title || '可视化') + '</div>';
    var viz = c.el('div', 'viz');
    var cv = c.doc.createElement('canvas');
    cv.width = 760; cv.height = 470;
    viz.appendChild(cv);
    var cap = c.el('div', 'viz-cap');
    cap.innerHTML = '<span>' + c.esc(s.visual.payload.caption || '') + '</span><span>' +
      (s.visual.type === 'moon' ? '月相' : '方位等距投影') + '</span>';
    viz.appendChild(cap);
    wrap.appendChild(viz);
    /* 兼容约定：canvas 由 app.js 统一在插入 DOM 后绘制 */
    wrap._canvas = { cv: cv, type: s.visual.type, payload: s.visual.payload };
    return wrap;
  }

  function renderMapref(s, c) {
    var wrap = c.el('div', 'sec mapref');
    var mb = c.el('button', 'mapref-btn',
      '<span class="ic">◎</span><span>' + c.esc(c.T('在实时星图中查看「{0}」', s.label)) + '</span><span class="ar">→</span>');
    mb.addEventListener('click', function () { c.openViewerAt(s.ra, s.dec, s.label); });
    wrap.appendChild(mb);
    return wrap;
  }

  function renderFollowup(s, c) {
    var wrap = c.el('div', 'sec followup');
    (s.items || []).forEach(function (q) {
      var b = c.el('button', '', c.esc(q));
      b.addEventListener('click', function () { c.ask(q); });
      wrap.appendChild(b);
    });
    return wrap;
  }

  function renderQuery(s, c) {
    var wrap = c.el('div', 'sec sec-query');
    var q = s.query;
    wrap.innerHTML = '<div class="sec-title">可复现查询<span class="st st-established">' +
      c.esc(q.coord.epoch) + '</span></div>';
    wrap.appendChild(c.el('div', 'q-coord', 'RA ' + c.esc(q.coord.ra) + '　Dec ' + c.esc(q.coord.dec)));
    (q.queries || []).forEach(function (qq) {
      var d = c.el('details', 'q-block');
      d.appendChild(c.el('summary', '', c.esc(qq.title) + ' · ' + c.esc(qq.endpoint.name)));
      var pre = c.el('pre', 'q-sql');
      pre.textContent = qq.sql;
      d.appendChild(pre);
      var bar = c.el('div', 'q-bar');
      var btn = c.el('button', 'mini-btn', '复制查询');
      btn.addEventListener('click', function () {
        c.copyText(qq.sql, btn);
      });
      bar.appendChild(btn);
      var a = c.el('a', 'q-link', '打开 ' + c.esc(qq.endpoint.name) + ' ↗');
      a.href = qq.endpoint.url; a.target = '_blank'; a.rel = 'noopener';
      bar.appendChild(a);
      d.appendChild(bar);
      d.appendChild(c.el('div', 'q-hint', c.esc(qq.endpoint.hint)));
      wrap.appendChild(d);
    });
    var links = c.el('div', 'q-links');
    (q.links || []).forEach(function (l) {
      var a2 = c.el('a', 'q-link', c.esc(l.label) + ' ↗');
      a2.href = l.url; a2.target = '_blank'; a2.rel = 'noopener';
      links.appendChild(a2);
    });
    wrap.appendChild(links);
    return wrap;
  }

  function renderAttach(s, c) {
    var wrap = c.el('div', 'sec sec-attach');
    wrap.innerHTML = '<div class="sec-title">附件<span class="st st-established">' +
      (s.items || []).length + ' 个</span></div>';
    if (s.note) wrap.appendChild(c.el('div', 'sec-note', c.esc(c.tn(s.note))));
    var alist = c.el('div', 'atch-list');
    (s.items || []).forEach(function (it) {
      var row = c.el('div', 'atch-row');
      var head = '<div class="ar-head">';
      if (it.kind === 'image' && it.thumb) {
        head += '<span class="ar-thumb"><img alt="" src="' + c.esc(it.thumb) + '"></span>';
      } else {
        head += '<span class="ar-ic">' + c.esc((it.kind === 'fits' ? 'FITS' : it.kindLabel)) + '</span>';
      }
      head += '<span class="ar-name">' + c.esc(it.name) + '</span>' +
        '<span class="ar-meta">' + c.esc(it.size) + ' · ' + c.esc(it.kindLabel) +
        (it.width ? ' · ' + it.width + '×' + it.height : '') +
        (it.chars ? ' · ' + it.chars + ' 字' : '') + '</span></div>';
      row.innerHTML = head;
      if (it.facts && it.facts.length) {
        var grid = c.el('div', 'kv ar-kv');
        it.facts.forEach(function (p) {
          grid.appendChild(c.el('div', 'k', c.esc(p[0])));
          grid.appendChild(c.el('div', 'v', c.esc(String(p[1]))));
        });
        row.appendChild(grid);
      }
      if (it.note) row.appendChild(c.el('div', 'ar-note', c.esc(it.note)));
      alist.appendChild(row);
    });
    wrap.appendChild(alist);
    return wrap;
  }

  function renderGearfit(s, c) {
    var wrap = c.el('div', 'sec sec-gearfit');
    var f = s.fit;
    var tone = f.verdict ? f.verdict.tone : 'warn';
    wrap.innerHTML = '<div class="sec-title">器材匹配<span class="gf-st gf-' + tone + '">' +
      c.esc(f.verdict ? f.verdict.label : '仅参数') + '</span></div>';
    var rows = [['器材', f.gear.name]];
    if (f.fov) rows.push(['视场', f.fov.w + '° × ' + f.fov.h + '°']);
    if (f.targetSizeArcmin) rows.push(['目标角径', f.targetSizeArcmin + '′']);
    if (f.ratio != null) rows.push(['占视场', '长边 ' + f.ratio + '%' + (f.ratioShort != null ? ' · 短边 ' + f.ratioShort + '%' : '')]);
    if (f.pixelScale) rows.push(['像元比例', f.pixelScale + '″/px']);
    if (f.sampleIdeal && f.sampleVerdict) rows.push(['像元采样', f.sampleVerdict + ' · 建议 ' + f.sampleIdeal + '″/px']);
    rows.push(['极限星等', f.limitingMag + ' 等']);
    rows.push(['单张上限', f.exposure + ' 秒（Bortle ' + f.bortle + '）']);
    var gtab = c.el('div', 'gf-table');
    rows.forEach(function (r) {
      var row = c.el('div', 'gfr');
      row.innerHTML = '<span class="gk">' + c.esc(r[0]) + '</span><span class="gv">' + c.esc(String(r[1])) + '</span>';
      gtab.appendChild(row);
    });
    wrap.appendChild(gtab);
    (f.checks || []).forEach(function (ck) {
      var line = c.el('div', 'gf-check' + (ck.ok ? '' : ' bad'));
      line.innerHTML = '<span class="ic">' + (ck.ok ? '✓' : '!') + '</span>' +
        '<span class="k">' + c.esc(ck.name) + '</span><span class="v">' + c.esc(ck.detail) + '</span>';
      wrap.appendChild(line);
    });
    if (s.reused) {
      var rr = c.el('div', 'gf-check');
      rr.innerHTML = '<span class="ic">↺</span><span class="k">沿用</span><span class="v">上次用的 ' +
        c.esc(f.gear.name) + '（第 ' + s.reused.n + ' 次）</span>';
      wrap.appendChild(rr);
    }
    return wrap;
  }

  function renderSystem(s, c) {
    var wrap = c.el('div', 'sec');
    wrap.innerHTML = '<div class="sec-title">' + c.esc(s.title || '视图指令') +
      '<span class="st st-established">已解析</span></div>';
    var act = c.el('div', 'sys-act');
    act.innerHTML = '<span class="k">动作</span><span class="v">' + c.esc(s.verb || '') + '</span>' +
      '<span class="t">→ ' + c.esc(s.target || '') + '</span>';
    wrap.appendChild(act);
    var tbl = c.el('dl', 'kv');
    (s.fields || []).forEach(function (f) {
      tbl.appendChild(c.el('dt', '', c.esc(f.label)));
      tbl.appendChild(c.el('dd', '', c.esc(f.value)));
    });
    wrap.appendChild(tbl);
    if (s.done) wrap.appendChild(c.el('div', 'sec-note', c.esc(s.done)));
    return wrap;
  }

  function reviewStatus(s) {
    var cls = (s.evidenceStatus === 'VERIFIED' || (!s.evidenceStatus && s.passed)) ? 'st-established' : 'st-emerging';
    var text;
    if (s.evidenceStatus === 'VERIFIED') text = '逻辑自洽 · 证据充分';
    else if (s.evidenceStatus === 'PARTIAL') text = '逻辑自洽 · 证据有限';
    else if (s.evidenceStatus === 'UNVERIFIED') text = '证据未核验';
    else if (s.evidenceStatus === 'EVIDENCE_INSUFFICIENT') text = '证据不足';
    else text = s.passed ? '逻辑自洽' : '存在缺口';
    return { cls: cls, text: text };
  }

  function reviewCheckRow(ck, c) {
    var row = c.el('div', 'rv-row' + (ck.ok ? '' : ' bad'));
    row.innerHTML = '<span class="ic">' + (ck.ok ? '✓' : '!') + '</span><span class="k">' + c.esc(ck.k) + '</span><span class="v">' + c.esc(ck.v) + '</span>';
    return row;
  }

  function reviewGateBlock(s, eg, c) {
    var gwrap = c.el('div', 'review');
    var lc = c.el('div', 'rv-row' + (s.logicalConsistency === 'PASS' ? '' : ' bad'));
    lc.innerHTML = '<span class="ic">' + (s.logicalConsistency === 'PASS' ? '✓' : '!') + '</span>' +
      '<span class="k">逻辑自洽</span><span class="v">' + c.esc(c.tn(s.logicalConsistency === 'PASS' ? '通过' : '存在缺口')) + '</span>';
    gwrap.appendChild(lc);
    var es = c.el('div', 'rv-row' + (eg.status === 'VERIFIED' ? '' : ' bad'));
    es.innerHTML = '<span class="ic">' + (eg.status === 'VERIFIED' ? '✓' : '!') + '</span>' +
      '<span class="k">证据充分性</span><span class="v">' + c.esc(c.tn(eg.status || '未评估')) + '</span>';
    gwrap.appendChild(es);
    var cnt = c.el('div', 'rv-row');
    cnt.innerHTML = '<span class="ic">·</span><span class="k">来源统计</span><span class="v">' +
      c.esc('合格 ' + (eg.validEvidenceCount || 0) + ' · 辅助 ' + (eg.auxiliaryEvidenceCount || 0) +
        ' · unknown ' + (eg.unknownEvidenceCount || 0) + ' · 排除 ' + (eg.offTopicEvidenceCount || 0)) + '</span>';
    gwrap.appendChild(cnt);
    (eg.reasons || []).forEach(function (r) {
      var row = c.el('div', 'rv-row bad');
      row.innerHTML = '<span class="ic">!</span><span class="k">证据说明</span><span class="v">' + c.esc(c.tn(r)) + '</span>';
      gwrap.appendChild(row);
    });
    if ((eg.missingSources || []).length) {
      var ms = c.el('div', 'rv-row bad');
      ms.innerHTML = '<span class="ic">!</span><span class="k">缺失来源</span><span class="v">' +
        c.esc(eg.missingSources.slice(0, 6).join('、')) + '</span>';
      gwrap.appendChild(ms);
    }
    return gwrap;
  }

  /* 置信度徽章：模块缺失时显示 "?" 占位。 */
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

  function renderReview(s, c) {
    var wrap = c.el('div', 'sec');
    var st = reviewStatus(s);
    var fold = c.el('details', 'review-fold');
    var sum = c.el('summary', '');
    sum.appendChild(c.el('span', 'review-title', c.esc(c.tn(s.title || '评审结论'))));
    sum.appendChild(c.el('span', 'st ' + st.cls, c.esc(st.text)));
    /* verdict / review 结论旁显示可信度徽章（证据状态来自 evidenceStatus 或 evidenceGate） */
    var badge = confidenceBadgeNode(s, c);
    if (badge) sum.appendChild(badge);
    fold.appendChild(sum);
    var rv = c.el('div', 'review');
    (s.checks || []).forEach(function (ck) { rv.appendChild(reviewCheckRow(ck, c)); });
    fold.appendChild(rv);
    var eg = s.evidenceGate || null;
    if (eg) fold.appendChild(reviewGateBlock(s, eg, c));
    if (s.note) fold.appendChild(c.el('div', 'sec-note', c.esc(c.tn(s.note))));
    wrap.appendChild(fold);
    return wrap;
  }

  function renderModel(s, c) {
    var wrap = c.el('div', 'sec');
    var src = s.source;
    var card = c.el('div', 'model-note' + (s.fallback ? ' fallback' : ''));
    card.innerHTML = '<div class="bd">' + c.esc(s.text) + '</div>' +
      '<div class="who" aria-hidden="true"><span class="av" style="background:' + c.esc(src.dot) + '">' + c.esc(src.sigil) + '</span>' +
      '<span class="nm2">' + c.esc(src.name) + '</span><span class="vd">' + c.esc(src.vendor) + '</span>' +
      (s.latency ? '<span class="lat">' + s.latency + ' ms</span>' : '') + '</div>';
    wrap.appendChild(card);
    return wrap;
  }

  function renderCompare(s, c) {
    var wrap = c.el('div', 'sec');
    var grid = c.el('div', 'compare');
    (s.items || []).forEach(function (it) {
      var card = c.el('div', 'model-note' + (it.fallback ? ' fallback' : ''));
      card.innerHTML =
        '<div class="who"><span class="av" style="background:' + c.esc(it.dot) + '">' + c.esc(it.sigil) + '</span>' +
        '<span class="nm2">' + c.esc(it.name) + '</span>' +
        (it.latency ? '<span class="lat">' + it.latency + ' ms</span>' : '') + '</div>' +
        '<div class="bd">' + c.esc(it.text) + '</div>';
      grid.appendChild(card);
    });
    wrap.appendChild(grid);
    return wrap;
  }

  function renderGap(s, c) {
    var wrap = c.el('div', 'sec sec-gap');
    var gbox = c.el('div', 'gap-list');
    (s.items || []).forEach(function (it) {
      var row = c.el('div', 'gap-row');
      row.innerHTML = '<span class="gk">' + c.esc(it.k) + '</span>' +
        '<span class="gv">' + c.esc(it.v) + '</span>';
      gbox.appendChild(row);
    });
    wrap.appendChild(gbox);
    return wrap;
  }

  R.register('visual', renderVisual);
  R.register('mapref', renderMapref);
  R.register('followup', renderFollowup);
  R.register('query', renderQuery);
  R.register('attach', renderAttach);
  R.register('gearfit', renderGearfit);
  R.register('system', renderSystem);
  R.register('review', renderReview);
  R.register('model', renderModel);
  R.register('compare', renderCompare);
  R.register('gap', renderGap);
})(typeof window !== 'undefined' ? window : globalThis);
