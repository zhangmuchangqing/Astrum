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

  /* 失败态已有紧凑缺口三行说明，不再叠加边界卡（即使折叠也不加）。 */
  function isBoundarySuppressed(s, tier, hasGap) {
    return s.kind === 'boundary' && (tier === 'unknown' || !!hasGap);
  }

  /* 评审章节的抑制：问候类没有事实可评审；A/B 简单答案不需要内部评审。 */
  function isReviewSuppressed(s, ans, ctx) {
    if (s.kind !== 'review') return false;
    if (ans.intent === 'smalltalk' || ctx.tier === 'unknown') return true;
    return ctx.mode === 'A' || ctx.mode === 'B';
  }

  /* evidence 分流：论文型“研究证据”由 research-panel 展示，本地数据留在依据区。 */
  function classifyEvidence(s, ctx) {
    if (!ctx.hasPapers) return 'basis';
    return /研究证据/.test(String(s.title || '')) ? 'detail' : 'basis';
  }

  /* 分区归属：verify 折叠条 / 依据区 / 详情区 / 主区。 */
  function classifySection(s, ctx) {
    var verifyKinds = ctx.verifyKinds || {};
    if (verifyKinds[s.kind]) return 'verify';
    if (s.kind === 'evidence') return classifyEvidence(s, ctx);
    if (s.kind === 'sources' || s.kind === 'review' ||
      s.kind === 'consensus' || s.kind === 'followup') return 'detail';
    return 'main';
  }

  /* 只按“此前是否已经出现过 verdict”标记主区 analysis 的结论去重。 */
  function tagMainEntries(sections, summaryMode) {
    var hasSummaryVerdict = false;
    return sections.map(function (s) {
      if (s.kind === 'verdict' && summaryMode) hasSummaryVerdict = true;
      return {
        section: s,
        stripSummary: s.kind === 'analysis' && hasSummaryVerdict
      };
    });
  }

  /* 单个章节的去留：过滤 / 详情 / 分区，不处理顺序与去重标记。 */
  function placeSection(s, ans, ctx, hasGap, plan, mainSections) {
    if (isBoundarySuppressed(s, ctx.tier, hasGap)) { plan.filtered.push(s); return; }
    /* 标记为 detail 的章节（研究结论列表、边界、追问）只进科研详情。 */
    if (s.detail) { plan.detail.push(s); return; }
    if (isReviewSuppressed(s, ans, ctx)) { plan.filtered.push(s); return; }
    var group = classifySection(s, ctx);
    if (group === 'main') mainSections.push(s);
    else plan[group].push(s);
  }

  function buildSectionPlan(ans, ctx) {
    ctx = ctx || {};
    var sections = (ans && ans.sections) || [];
    var consumed = ctx.consumed || {};
    var hasGap = sections.some(function (x) { return x && x.kind === 'gap'; });
    var summaryMode = ctx.mode === 'C' || ctx.mode === 'D' || ctx.mode === 'E';
    var plan = { summaryMode: summaryMode, main: [], basis: [], verify: [], detail: [], filtered: [] };
    var mainSections = [];

    sections.forEach(function (s, i) {
      if (!s || consumed[i]) return;
      placeSection(s, ans || {}, ctx, hasGap, plan, mainSections);
    });

    plan.main = tagMainEntries(mainSections, summaryMode);
    return plan;
  }

  root.AstroAnswerPlan = {
    buildSectionPlan: buildSectionPlan,
    /* 以下为拆分后的纯子函数，供独立测试与复用；不改变 buildSectionPlan 的对外结构。 */
    isBoundarySuppressed: isBoundarySuppressed,
    isReviewSuppressed: isReviewSuppressed,
    classifyEvidence: classifyEvidence,
    classifySection: classifySection,
    tagMainEntries: tagMainEntries,
    placeSection: placeSection
  };
})(typeof window !== 'undefined' ? window : globalThis);
