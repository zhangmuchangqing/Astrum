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
