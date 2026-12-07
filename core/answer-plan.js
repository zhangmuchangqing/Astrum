/* ASTRUM · 答案章节编排（纯函数）
 *
 * 从 core/app.js 的 renderAnswer 中抽出的「哪些章节进主区/依据区/核验条/详情区，
 * 哪些被过滤」判定。只做分类与顺序保持，不创建 DOM、不读全局设置。
 *
 * ctx: {
 *   mode: 'A'|'B'|'C'|'D'|'E',
 *   tier: 'fact'|'unknown'|...,
 *   consumed: { [sectionIndex]: 1 },   叙述层已消费的章节
 *   hasPapers: boolean,                本轮是否有论文型研究结果
 *   verifyKinds: { [kind]: true }      需要收进核验条的 kind
 * }
 */
(function (root) {
  'use strict';

  function buildSectionPlan(ans, ctx) {
    ctx = ctx || {};
    var sections = (ans && ans.sections) || [];
    var consumed = ctx.consumed || {};
    var verifyKinds = ctx.verifyKinds || {};
    var mode = ctx.mode;
    var tier = ctx.tier;
    var hasPapers = !!ctx.hasPapers;
    var hasGap = sections.some(function (x) { return x && x.kind === 'gap'; });
    var summaryMode = mode === 'C' || mode === 'D' || mode === 'E';
    var hasSummaryVerdict = false;

    var plan = { summaryMode: summaryMode, main: [], basis: [], verify: [], detail: [], filtered: [] };

    sections.forEach(function (s, i) {
      if (!s) return;
      if (consumed[i]) return;
      /* 失败态已有紧凑缺口三行说明，不再叠加边界卡（即使折叠也不加）。 */
      if (s.kind === 'boundary' && (tier === 'unknown' || hasGap)) { plan.filtered.push(s); return; }
      /* 标记为 detail 的章节（研究结论列表、边界、追问）只进科研详情。 */
      if (s.detail) { plan.detail.push(s); return; }
      /* 问候类输入没有事实可评审，跳过评审章节。 */
      if ((ans.intent === 'smalltalk' || tier === 'unknown') && s.kind === 'review') { plan.filtered.push(s); return; }
      /* 简单答案不需要内部评审；meta.review 仍保留供反馈诊断。 */
      if ((mode === 'A' || mode === 'B') && s.kind === 'review') { plan.filtered.push(s); return; }
      /* 核对类章节统一收进一个折叠条。 */
      if (verifyKinds[s.kind]) { plan.verify.push(s); return; }
      if (s.kind === 'evidence') {
        /* 论文型“研究证据”由 research-panel 统一展示；本地参数/星历数据仍留在依据区。 */
        if (hasPapers && /研究证据/.test(String(s.title || ''))) { plan.detail.push(s); return; }
        plan.basis.push(s); return;
      }
      if (s.kind === 'sources' || s.kind === 'review' || s.kind === 'consensus') {
        plan.detail.push(s); return;
      }
      /* 推荐问题属于后续入口，不占据正文阅读顺序。 */
      if (s.kind === 'followup') { plan.detail.push(s); return; }
      if (s.kind === 'verdict' && summaryMode) hasSummaryVerdict = true;
      plan.main.push({
        section: s,
        /* 结论已在上方强调区完整表达时，综合分析里重复的「核心结论：」段不再重复展示。
         * 与原实现一致：只看“此前是否已经出现过 verdict”。 */
        stripSummary: s.kind === 'analysis' && hasSummaryVerdict
      });
    });

    return plan;
  }

  root.AstroAnswerPlan = { buildSectionPlan: buildSectionPlan };
})(typeof window !== 'undefined' ? window : globalThis);
