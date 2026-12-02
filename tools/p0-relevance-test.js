/* ASTRUM · P0-01 来源切题度/相关性评价测试
 * 覆盖：关键词相似但主题不相关 / 主题相关但不支持 / 直接支持 / 间接支持 /
 *       反对结论 / 仅摘要 / 元数据不完整 / DOI 无法核验 / unknown / 证据携带 /
 *       rank 兜底降级不参与结论。
 */
'use strict';

var path = require('path');
var ROOT = path.resolve(__dirname, '..');

global.window = global;
global.localStorage = {
  _d: {},
  getItem: function (k) { return this._d[k] || null; },
  setItem: function (k, v) { this._d[k] = v; },
  removeItem: function (k) { delete this._d[k]; }
};

['data/catalog.js', 'data/knowledge.js', 'data/bodies.js', 'data/places.js',
 'core/astro.js', 'core/agents.js', 'core/sources.js', 'core/evidence.js', 'core/research.js'].forEach(function (f) {
  require(path.join(ROOT, f));
});

var A = global.AstroEvidence, R = global.Research;
var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}

if (!A || typeof A.relevanceOf !== 'function') { console.log('FAIL | AstroEvidence.relevanceOf 缺失'); process.exit(1); }
if (!R || typeof R.rank !== 'function') { console.log('FAIL | Research.rank 缺失'); process.exit(1); }

function rel(x) { return A.relevanceOf(x); }

/* 1. 关键词相似但主题不相关 */
var r1 = rel({ topicFit: 'irrelevant', termCoverage: 0.6 });
ok('关键词相似但主题不相关 -> irrelevant/不可入结论',
  r1.level === 'irrelevant' && r1.eligibleForConclusion === false, r1.level);

/* 2. 主题相关但不能支持结论 */
var r2 = rel({ topicFit: 'relevant', termCoverage: 0.05 });
ok('主题相关但覆盖极低 -> 非 direct/不可入结论',
  r2.level !== 'direct' && r2.eligibleForConclusion === false && r2.conclusionSupport === 'unknown', r2.level);

/* 3. 直接支持 */
var r3 = rel({ topicFit: 'relevant', termCoverage: 0.6 });
ok('直接支持 -> direct/可入结论', r3.level === 'direct' && r3.eligibleForConclusion === true, r3.level);

/* 4. 间接支持 */
var r4 = rel({ topicFit: 'relevant', termCoverage: 0.25 });
ok('间接支持 -> indirect/可入结论', r4.level === 'indirect' && r4.eligibleForConclusion === true, r4.level);

/* 5. 反对结论 */
var r5 = rel({ topicFit: 'relevant', termCoverage: 0.5, conclusionSupport: 'opposes' });
ok('反对结论 -> conclusionSupport=opposes', r5.conclusionSupport === 'opposes' && r5.level === 'direct', r5.conclusionSupport);

/* 6. 仅摘要 */
var r6 = rel({ topicFit: 'relevant', termCoverage: 0.5, abstractOnly: true });
ok('仅摘要 -> 结论支持受限(insufficient)且理由含"仅摘要"',
  r6.conclusionSupport === 'insufficient' && /仅摘要/.test(r6.reason), r6.conclusionSupport);

/* 7. 元数据不完整（核验 partial） */
var r7 = rel({ topicFit: 'relevant', termCoverage: 0.5, verificationState: 'partial' });
ok('核验未完成 -> 理由含"来源核验未完成"且支持度受限',
  /来源核验未完成/.test(r7.reason) && r7.conclusionSupport === 'insufficient', r7.conclusionSupport);

/* 8. DOI 无法核验（核验 unverified） */
var r8 = rel({ topicFit: 'relevant', termCoverage: 0.5, verificationState: 'unverified' });
ok('DOI 无法核验 -> 不支持度受限、理由标注',
  /来源核验未完成/.test(r8.reason) && r8.conclusionSupport === 'insufficient', r8.conclusionSupport);

/* 9. unknown 不得随意给高分 */
var r9 = rel({ topicFit: 'unknown', termCoverage: null });
ok('信号不足 -> unknown/不可入结论',
  r9.level === 'unknown' && r9.status === 'unknown' && r9.eligibleForConclusion === false, r9.level);

/* 10. 评价保留来源/版本/方法 */
ok('评价含 method/version/provenance',
  r3.status === 'rule' && r3.version && r3.provenance && r3.provenance.method === 'rule');

/* 11. 证据对象携带 relevance */
var ev = A.make({
  sourceId: 'src_test', sourceType: 'paper', title: '哈勃张力测量',
  relevance: r3
});
ok('makeEvidence 携带 relevance', !!(ev.relevance && ev.relevance.level === 'direct'));

/* 12. rank 计算 relevance 并对切题证据可入结论 */
var good = [{
  title: '哈勃张力：H0 测量争议', excerpt: '哈勃 张力 测量 争议 H0', sourceType: 'paper',
  url: 'https://www.nature.com/articles/x', date: '2024-05-01',
  doi: '10.1038/s41586-024-00001-1', authors: ['A'], extra: {}
}];
var ranked = R.rank(good, { terms: ['哈勃', '张力', '测量'] });
ok('rank 计算 reliability.relevance',
  ranked.length >= 1 && ranked[0].reliability && ranked[0].reliability.relevance, ranked.length ? ranked[0].reliability.relevance && ranked[0].reliability.relevance.level : 'none');
var g0 = ranked[0];
ok('切题证据可入结论(eligible)',
  g0.relevance && (g0.relevance.level === 'direct' || g0.relevance.level === 'indirect') && g0.relevance.eligibleForConclusion === true,
  g0.relevance && g0.relevance.level);

/* 13. P0-01A：无合格来源时不得用兜底塞进正式证据面板 */
var junk = [
  { title: 'Weather painting', excerpt: 'landscape art', sourceType: 'encyclopedia', url: 'https://example.org/a' },
  { title: 'Cooking pasta', excerpt: 'recipe steps', sourceType: 'encyclopedia', url: 'https://example.org/b' }
];
var diag = {};
var fb = R.rank(junk, { terms: ['哈勃', '张力'], diag: diag });
ok('无合格来源时证据集合为空', fb.length === 0, String(fb.length));
ok('诊断记录保留被排除/无法确认的来源',
  (diag.excluded || []).length + (diag.unknown || []).length === 2,
  'excluded=' + (diag.excluded || []).length + ' unknown=' + (diag.unknown || []).length);
ok('诊断给出空证据原因', !!diag.reason && diag.empty === true, diag.reason || 'none');

console.log('\nRESULT ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
