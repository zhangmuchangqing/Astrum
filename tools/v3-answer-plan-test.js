/* ASTRUM · 答案章节编排纯函数测试
 *
 * 覆盖 renderAnswer 拆分出的 buildSectionPlan：
 *  - 主区顺序保持；
 *  - 依据区 / 核验条 / 详情区 / 过滤区的归类；
 *  - boundary + gap、smalltalk/unknown 评审、A/B 模式评审等既有例外；
 *  - verdict 之后 analysis 的“核心结论”去重标记；
 *  - consumed 章节跳过。
 *
 * 用法：node tools/v3-answer-plan-test.js
 */
'use strict';
var path = require('path');
var ROOT = path.resolve(__dirname, '..');
require(path.join(ROOT, 'core/answer-plan.js'));
var Plan = global.AstroAnswerPlan;

var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}
function sec(kind, extra) { return Object.assign({ kind: kind, title: kind }, extra || {}); }
function kinds(list) { return list.map(function (s) { return s.kind; }).join(','); }

ok('模块已加载', !!Plan && typeof Plan.buildSectionPlan === 'function');

var ans = {
  intent: 'research',
  sections: [
    sec('verdict'),
    sec('analysis'),
    sec('evidence', { title: '本地参数' }),
    sec('evidence', { title: '研究证据' }),
    sec('sources'),
    sec('review'),
    sec('consensus'),
    sec('followup'),
    sec('citation'),
    sec('boundary')
  ]
};
var ctx = {
  mode: 'C', tier: 'fact', consumed: {}, hasPapers: true,
  verifyKinds: { citation: true }
};
var p = Plan.buildSectionPlan(ans, ctx);

ok('主区顺序保持', kinds(p.main.map(function (x) { return x.section; })) === 'verdict,analysis,boundary');
ok('依据区放非论文证据', kinds(p.basis) === 'evidence');
ok('核验条收 citation', kinds(p.verify) === 'citation');
ok('论文证据进详情', p.detail.some(function (s) { return s.kind === 'evidence' && s.title === '研究证据'; }));
ok('sources/review/consensus/followup 进详情',
  ['sources', 'review', 'consensus', 'followup'].every(function (k) {
    return p.detail.some(function (s) { return s.kind === k; });
  }));

var gaps = {
  intent: 'research',
  sections: [sec('gap'), sec('boundary'), sec('boundary', { detail: true }), sec('verdict')]
};
var p2 = Plan.buildSectionPlan(gaps, { mode: 'C', tier: 'fact', hasPapers: false, verifyKinds: {} });
ok('有 gap 时 boundary 被过滤（含 detail）', p2.filtered.length === 2 && p2.filtered.every(function (s) { return s.kind === 'boundary'; }));
ok('gap 本身仍在主区', p2.main.some(function (x) { return x.section.kind === 'gap'; }));

var talk = { intent: 'smalltalk', sections: [sec('review'), sec('verdict')] };
ok('smalltalk 过滤 review', Plan.buildSectionPlan(talk, { mode: 'C', tier: 'fact', verifyKinds: {} }).filtered.length === 1);
ok('unknown tier 过滤 review', Plan.buildSectionPlan(talk, { mode: 'C', tier: 'unknown', verifyKinds: {} }).filtered.length === 1);
ok('A 模式过滤 review', Plan.buildSectionPlan({ intent: 'x', sections: [sec('review')] }, { mode: 'A', tier: 'fact', verifyKinds: {} }).filtered.length === 1);
ok('C 模式 review 进详情', Plan.buildSectionPlan({ intent: 'x', sections: [sec('review')] }, { mode: 'C', tier: 'fact', verifyKinds: {} }).detail.length === 1);

var withVerdict = { intent: 'x', sections: [sec('verdict'), sec('analysis'), sec('analysis')] };
var pv = Plan.buildSectionPlan(withVerdict, { mode: 'C', tier: 'fact', verifyKinds: {} });
ok('verdict 之后的 analysis 标记去重', pv.main[1].stripSummary === true && pv.main[2].stripSummary === true);
var beforeVerdict = { intent: 'x', sections: [sec('analysis'), sec('verdict')] };
var pa = Plan.buildSectionPlan(beforeVerdict, { mode: 'C', tier: 'fact', verifyKinds: {} });
ok('verdict 之前的 analysis 不去重', pa.main[0].stripSummary === false);
ok('A/B 模式不产生去重标记',
  Plan.buildSectionPlan(withVerdict, { mode: 'A', tier: 'fact', verifyKinds: {} }).main.every(function (x) { return !x.stripSummary; }));

var skipped = Plan.buildSectionPlan({ intent: 'x', sections: [sec('verdict'), sec('analysis')] },
  { mode: 'C', tier: 'fact', consumed: { 0: 1 }, verifyKinds: {} });
ok('consumed 章节被跳过', skipped.main.length === 1 && skipped.main[0].section.kind === 'analysis');

ok('summaryMode 仅 C/D/E',
  Plan.buildSectionPlan({ sections: [] }, { mode: 'C' }).summaryMode === true &&
  Plan.buildSectionPlan({ sections: [] }, { mode: 'B' }).summaryMode === false);

console.log('\nRESULT ' + pass + '/' + (pass + fail));
process.exitCode = fail ? 1 : 0;
