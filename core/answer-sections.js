/* ASTRUM · 答案章节渲染注册表（纯展示层）
 *
 * 目的：把原先 core/app.js 中 sectionNode 的「长 if/else 链」改为
 *       按 section.kind 注册的渲染器。新增章节只需 register(kind, fn)，
 *       不再扩展中央分支。
 *
 * 边界（必须遵守）：
 *  - 渲染器只负责 DOM 结构 / 文案 / 转义 / 交互接线；
 *  - 不取证、不调用模型、不推进 TaskState、不写业务存储；
 *  - 不依赖 app.js 的闭包变量，所需能力全部由 ctx 显式注入；
 *  - 未知 kind 或渲染异常不得让整条答案崩溃，同时记录可定位诊断。
 */
(function (root) {
  'use strict';

  var RENDERERS = Object.create(null);
  var DIAG = { unknownKinds: {}, errors: [], last: null };

  function register(kind, fn) {
    if (typeof kind === 'string' && kind && typeof fn === 'function') RENDERERS[kind] = fn;
  }
  function has(kind) { return !!RENDERERS[kind]; }
  function kinds() { return Object.keys(RENDERERS); }

  /* 未知 kind 或渲染异常时返回空容器（与旧 sectionNode 的默认空 div 一致），
   * 但附上 data-* 标记并写入诊断，避免静默失败。 */
  function render(s, ctx) {
    ctx = ctx || {};
    var wrap = ctx.el ? ctx.el('div', 'sec') : null;
    if (!wrap) throw new Error('AstroAnswerSections.render 缺少 ctx.el');
    if (!s || !s.kind) {
      wrap.className = 'sec sec-invalid';
      wrap.setAttribute('data-section-error', 'missing-kind');
      return wrap;
    }
    var fn = RENDERERS[s.kind];
    if (!fn) {
      if (!DIAG.unknownKinds[s.kind]) {
        DIAG.unknownKinds[s.kind] = 1;
        try { console.warn('[answer-sections] 未知章节类型: ' + s.kind); } catch (e) { /* ignore */ }
      }
      wrap.setAttribute('data-unknown-kind', String(s.kind));
      return wrap;
    }
    try {
      var out = fn(s, ctx);
      return out || wrap;
    } catch (e) {
      DIAG.errors.push({ kind: s.kind, message: String(e && e.message || e) });
      DIAG.last = { kind: s.kind, message: String(e && e.message || e) };
      try { console.error('[answer-sections] 章节渲染失败: ' + s.kind, e); } catch (x) { /* ignore */ }
      wrap.className = 'sec sec-render-error';
      wrap.setAttribute('data-section-error', String(s.kind));
      return wrap;
    }
  }

  /* ---------------- 各章节渲染器 ---------------- */

  register('verdict', function (s, c) {
    var wrap = c.el('div', 'sec');
    var highlight = c.mode === 'C' || c.mode === 'D' || c.mode === 'E';
    wrap.className = 'sec sec-verdict' + (highlight ? ' answer-summary' : ' answer-lead') +
      (c.tier === 'unknown' ? ' quiet' : '');
    wrap.innerHTML = '<p class="head">' + c.esc(s.head) + '</p>' + (s.sub ? '<p class="sub">' + c.esc(s.sub) + '</p>' : '');
    return wrap;
  });

  register('analysis', function (s, c) {
    var wrap = c.el('div', 'sec sec-analysis');
    var abox = c.el('div', 'analysis-body');
    (s.paragraphs || []).forEach(function (p) {
      var line = c.el('p', 'analysis-p' + (p.role === 'limitation' ? ' limit' : ''));
      line.textContent = String(p.text || '');
      abox.appendChild(line);
    });
    wrap.appendChild(abox);
    return wrap;
  });

  register('sources', function (s, c) {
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
  });

  register('evidence', function (s, c) {
    var wrap = c.el('div', 'sec');
    wrap.innerHTML = '<div class="sec-title">' + c.esc(s.title || '依据') +
      (s.status ? '<span class="st st-' + s.status + '">' + c.statusLabel(s.status) + '</span>' : '') + '</div>';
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
  });

  register('gap', function (s, c) {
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
  });

  register('gearfit', function (s, c) {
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
  });

  register('query', function (s, c) {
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
  });

  register('system', function (s, c) {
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
  });

  register('review', function (s, c) {
    var wrap = c.el('div', 'sec');
    wrap.innerHTML = '<details class="review-fold"><summary>' +
      c.esc(c.tn(s.title || '评审结论')) +
      '<span class="st ' + ((s.evidenceStatus === 'VERIFIED' || (!s.evidenceStatus && s.passed)) ? 'st-established' : 'st-emerging') + '">' +
      (s.evidenceStatus === 'VERIFIED' ? '逻辑自洽 · 证据充分'
        : s.evidenceStatus === 'PARTIAL' ? '逻辑自洽 · 证据有限'
          : s.evidenceStatus === 'UNVERIFIED' ? '证据未核验'
            : s.evidenceStatus === 'EVIDENCE_INSUFFICIENT' ? '证据不足'
              : (s.passed ? '逻辑自洽' : '存在缺口')) + '</span></summary></details>';
    var rvd = wrap.querySelector('.review-fold');
    var rv = c.el('div', 'review');
    (s.checks || []).forEach(function (ck) {
      var row = c.el('div', 'rv-row' + (ck.ok ? '' : ' bad'));
      row.innerHTML = '<span class="ic">' + (ck.ok ? '✓' : '!') + '</span><span class="k">' + c.esc(ck.k) + '</span><span class="v">' + c.esc(ck.v) + '</span>';
      rv.appendChild(row);
    });
    rvd.appendChild(rv);
    var eg = s.evidenceGate || null;
    if (eg) {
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
      rvd.appendChild(gwrap);
    }
    if (s.note) rvd.appendChild(c.el('div', 'sec-note', c.esc(c.tn(s.note))));
    return wrap;
  });

  register('model', function (s, c) {
    var wrap = c.el('div', 'sec');
    var src = s.source;
    var card = c.el('div', 'model-note' + (s.fallback ? ' fallback' : ''));
    card.innerHTML = '<div class="bd">' + c.esc(s.text) + '</div>' +
      '<div class="who" aria-hidden="true"><span class="av" style="background:' + c.esc(src.dot) + '">' + c.esc(src.sigil) + '</span>' +
      '<span class="nm2">' + c.esc(src.name) + '</span><span class="vd">' + c.esc(src.vendor) + '</span>' +
      (s.latency ? '<span class="lat">' + s.latency + ' ms</span>' : '') + '</div>';
    wrap.appendChild(card);
    return wrap;
  });

  register('compare', function (s, c) {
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
  });

  register('consensus', function (s, c) {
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
  });

  register('observe', function (s, c) {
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
  });

  register('rank', function (s, c) {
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
  });

  register('list', function (s, c) {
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
  });

  register('custom', function (s, c) {
    var wrap = c.el('div', 'sec');
    var cn = c.el('div', 'custom-note');
    cn.innerHTML = '<div class="who"><span class="sg" style="color:' + c.esc(s.agent.color) + '">' + c.esc(s.agent.sigil) +
      '</span><span class="nm2">' + c.esc(s.agent.name) + (s.agent.cn ? ' · ' + c.esc(s.agent.cn) : '') +
      '</span><span class="rl">' + c.esc(s.agent.role || '') + '</span></div><div class="bd">' + c.esc(s.text) + '</div>';
    wrap.appendChild(cn);
    return wrap;
  });

  register('boundary', function (s, c) {
    var wrap = c.el('div', 'sec');
    wrap.innerHTML = '<div class="boundary"><span class="lbl">' +
      (s.mode === 'uncertain' ? c.L('需要注意') : c.L('阅读提示')) + '</span>' + c.esc(s.text) + '</div>';
    return wrap;
  });

  register('visual', function (s, c) {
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
  });

  register('mapref', function (s, c) {
    var wrap = c.el('div', 'sec mapref');
    var mb = c.el('button', 'mapref-btn',
      '<span class="ic">◎</span><span>' + c.esc(c.T('在实时星图中查看「{0}」', s.label)) + '</span><span class="ar">→</span>');
    mb.addEventListener('click', function () { c.openViewerAt(s.ra, s.dec, s.label); });
    wrap.appendChild(mb);
    return wrap;
  });

  register('synthesis', function (s, c) {
    var wrap = c.el('div', 'sec sec-synthesis');
    wrap.innerHTML = '<div class="sec-title">证据概览' +
      (s.available ? '<span class="st st-established">已组织</span>'
        : '<span class="st st-emerging">无证据</span>') + '</div>';
    wrap.appendChild(c.el('div', 'syn-lead', c.esc(c.tn(s.lead || ''))));

    if (s.timeSpan && s.timeSpan.kinds) {
      var tk = Object.keys(s.timeSpan.kinds);
      if (tk.length) {
        var parts = tk.map(function (k) {
          var v = s.timeSpan.kinds[k];
          var lab = (s.timeSpanLabels && s.timeSpanLabels[k]) || k;
          return lab + ' ' + v.oldest + ' ~ ' + v.newest + '（' + v.count + ' 条）';
        });
        wrap.appendChild(c.el('div', 'syn-time', '时间范围：' + parts.join('；')));
      }
    }

    (s.groups || []).forEach(function (g) {
      var box = c.el('div', 'syn-group');
      box.appendChild(c.el('div', 'syn-ghead',
        c.tn(g.label + ' · ' + g.count + ' 条' + (g.supported ? ' · ' + g.supported + ' 条可溯源' : ''))));
      if (g.strictEmpty) {
        box.appendChild(c.el('div', 'syn-strict-empty',
          c.tn('严格证据门槛下，该方面只有待核验证据，未纳入关键摘录（可在「Scholar · 研读」中放宽门槛）。')));
      }
      (g.points || []).forEach(function (p) {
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
        box.appendChild(row);
      });
      wrap.appendChild(box);
    });

    if (s.gaps && s.gaps.length) {
      wrap.appendChild(c.el('div', 'syn-gap', '本轮未检索到证据的方面：' + s.gaps.join('、')));
    }
    if (s.limits && s.limits.length) {
      var ul = c.el('div', 'syn-limits');
      s.limits.forEach(function (t) { ul.appendChild(c.el('div', 'syn-limit', '· ' + c.tn(t))); });
      wrap.appendChild(ul);
    }
    return wrap;
  });

  register('web', function (s, c) {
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
    (s.items || []).forEach(function (it) {
      var row = c.el('div', 'web-item');
      var head = '<div class="wt">' + (it.id ? '<span class="ev-id">' + c.esc(it.id) + '</span> ' : '') +
        c.esc(it.title) + '</div>';
      var meta2 = [];
      if (it.sourceType) meta2.push(c.sourceTypeLabel[it.sourceType] || it.sourceType);
      if (it.host) meta2.push(it.host);
      if (it.date) meta2.push('发表 ' + String(it.date).slice(0, 10));
      if (it.sourceKind) meta2.push('类型 ' + it.sourceKind);
      if (it.relevanceStatus) meta2.push('切题 ' + it.relevanceStatus);
      var metaHtml = meta2.length ? '<div class="wm">' + c.esc(meta2.join(' · ')) + '</div>' : '';
      var badge = '';
      if (it.status === 'pending') badge = '<span class="ev-badge pending">' + c.esc(c.tn('待核验')) + '</span>';
      else if (it.status === 'supported') badge = '<span class="ev-badge ok">' + c.esc(c.tn('可溯源')) + '</span>';
      if (it.eligibleForConclusion === false) badge += '<span class="ev-badge weak">' + c.esc(c.tn('辅助证据 · 不参与结论')) + '</span>';
      if (it.flags && it.flags.length) {
        var fmap = { 'no-url': '无链接', 'no-date': '无时间', 'abstract-only': '仅摘要' };
        var ftxt = it.flags.map(function (f) { return fmap[f] || f; }).join('/');
        badge += '<span class="ev-badge weak">' + c.esc(ftxt) + '</span>';
      }
      row.innerHTML = head + metaHtml +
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
      list.appendChild(row);
    });
    wrap.appendChild(list);
    return wrap;
  });

  register('source-status', function (s, c) {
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
  });

  register('evidence-gate', function (s, c) {
    var wrap = c.el('div', 'sec sec-evidence-gate');
    var g0 = s.gate || {};
    wrap.innerHTML = '<div class="sec-title">' + c.esc(s.title || '证据充分性') +
      '<span class="st ' + (g0.status === 'VERIFIED' ? 'st-established' : 'st-emerging') + '">' +
      c.esc(c.tn(g0.status || '未评估')) + '</span></div>';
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
  });

  register('evidence-diagnostic', function (s, c) {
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
  });

  register('conflict', function (s, c) {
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
  });

  register('citation', function (s, c) {
    var wrap = c.el('div', 'sec sec-citation');
    var vlabel = { 'verified': '可溯源', 'partially-verified': '部分待核验', 'no-source-url': '缺少原文链接', 'no-evidence': '无检索证据' };
    wrap.innerHTML = '<div class="sec-title">' + c.esc(c.tn(s.title || '引用核验')) +
      '<span class="st ' + (s.verdict === 'verified' ? 'st-established' : 'st-emerging') + '">' +
      c.esc(c.tn(vlabel[s.verdict] || s.verdict)) + '</span></div>';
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
  });

  register('attach', function (s, c) {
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
  });

  register('followup', function (s, c) {
    var wrap = c.el('div', 'sec followup');
    (s.items || []).forEach(function (q) {
      var b = c.el('button', '', c.esc(q));
      b.addEventListener('click', function () { c.ask(q); });
      wrap.appendChild(b);
    });
    return wrap;
  });

  root.AstroAnswerSections = {
    register: register,
    render: render,
    has: has,
    kinds: kinds,
    diagnostics: function () {
      return {
        unknownKinds: Object.keys(DIAG.unknownKinds),
        errors: DIAG.errors.slice(),
        last: DIAG.last
      };
    },
    resetDiagnostics: function () {
      DIAG.unknownKinds = {};
      DIAG.errors = [];
      DIAG.last = null;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
