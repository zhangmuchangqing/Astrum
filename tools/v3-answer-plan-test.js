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

/* ---------------- 拆分后的纯子函数最小用例 ---------------- */
ok('边界抑制：gap 存在时 boundary 被抑制', Plan.isBoundarySuppressed(sec('boundary'), 'fact', true) === true);
ok('边界抑制：unknown tier 抑制 boundary', Plan.isBoundarySuppressed(sec('boundary'), 'unknown', false) === true);
ok('边界抑制：普通事实边界不抑制', Plan.isBoundarySuppressed(sec('boundary'), 'fact', false) === false);
ok('边界抑制：非 boundary 不适用', Plan.isBoundarySuppressed(sec('verdict'), 'fact', true) === false);

ok('评审抑制：smalltalk', Plan.isReviewSuppressed(sec('review'), { intent: 'smalltalk' }, { mode: 'C', tier: 'fact' }) === true);
ok('评审抑制：unknown tier', Plan.isReviewSuppressed(sec('review'), { intent: 'x' }, { mode: 'C', tier: 'unknown' }) === true);
ok('评审抑制：A/B 模式', Plan.isReviewSuppressed(sec('review'), { intent: 'x' }, { mode: 'A', tier: 'fact' }) === true);
ok('评审抑制：C 模式保留', Plan.isReviewSuppressed(sec('review'), { intent: 'x' }, { mode: 'C', tier: 'fact' }) === false);
ok('评审抑制：非 review 不适用', Plan.isReviewSuppressed(sec('evidence'), { intent: 'x' }, { mode: 'A', tier: 'fact' }) === false);

ok('evidence 分流：无论文进依据区', Plan.classifyEvidence(sec('evidence'), { hasPapers: false }) === 'basis');
ok('evidence 分流：论文研究证据进详情',
  Plan.classifyEvidence(sec('evidence', { title: '研究证据' }), { hasPapers: true }) === 'detail');
ok('evidence 分流：论文但本地数据仍进依据区',
  Plan.classifyEvidence(sec('evidence', { title: '本地参数' }), { hasPapers: true }) === 'basis');

ok('分区：核验类进 verify', Plan.classifySection(sec('citation'), { verifyKinds: { citation: true } }) === 'verify');
ok('分区：sources/consensus/followup 进详情',
  Plan.classifySection(sec('sources'), {}) === 'detail' &&
  Plan.classifySection(sec('consensus'), {}) === 'detail' &&
  Plan.classifySection(sec('followup'), {}) === 'detail');
ok('分区：普通章节进主区', Plan.classifySection(sec('verdict'), {}) === 'main');

var tagged = Plan.tagMainEntries([sec('verdict'), sec('analysis'), sec('analysis')], true);
ok('去重标记：verdict 后 analysis 为 true', tagged[1].stripSummary && tagged[2].stripSummary);
var tagged2 = Plan.tagMainEntries([sec('analysis'), sec('verdict')], true);
ok('去重标记：verdict 前 analysis 为 false', tagged2[0].stripSummary === false);
ok('去重标记：非 summaryMode 全为 false',
  Plan.tagMainEntries([sec('verdict'), sec('analysis')], false).every(function (x) { return !x.stripSummary; }));

var box = { filtered: [], detail: [], basis: [], verify: [], main: [] };
var ms = [];
Plan.placeSection(sec('boundary'), { intent: 'x' }, { mode: 'C', tier: 'fact' }, true, box, ms);
ok('placeSection：gap 边界进 filtered', box.filtered.length === 1 && ms.length === 0);
Plan.placeSection(sec('evidence', { title: '本地参数' }), { intent: 'x' },
  { mode: 'C', tier: 'fact', hasPapers: true }, false, box, ms);
ok('placeSection：本地证据进 basis', box.basis.length === 1);
Plan.placeSection(sec('verdict'), { intent: 'x' }, { mode: 'C', tier: 'fact' }, false, box, ms);
ok('placeSection：普通章节进主区候选', ms.length === 1 && ms[0].kind === 'verdict');

console.log('\nRESULT ' + pass + '/' + (pass + fail));
process.exitCode = fail ? 1 : 0;
