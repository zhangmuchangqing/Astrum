/* ASTRUM · P0-01 最终收口测试（A 来源治理 / B 证据门禁 / C 引用对账）
 * 覆盖 12 类回归 + 真实 Agent 主链路 + 兼容/离线/多轮。
 * 只做离线确定性验证；不伪造任何外部来源。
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
  'core/astro.js', 'core/runtime.js', 'core/agents.js', 'core/sources.js', 'core/evidence.js', 'core/research.js'
].forEach(function (f) { require(path.join(ROOT, f)); });

var A = global.AstroEvidence, R = global.Research, AC = global.AgentCore;
var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}
if (!A || !R || !AC) { console.log('FAIL | 模块缺失'); process.exit(1); }

function paper(title, extra) {
  return {
    title: title, excerpt: '哈勃张力 H0 测量 distance ladder Planck SH0ES tension measurement',
    sourceType: 'paper', url: 'https://iopscience.iop.org/article/10.3847/1538-4357/' + (extra || 'x'),
    host: 'iopscience.iop.org', date: '2025-01-01', doi: '10.3847/1538-4357/' + (extra || 'x'),
    authors: ['Riess'], extra: {}
  };
}
function simbad(title) {
  return {
    title: title || 'M31', excerpt: 'SIMBAD astronomical database object M31 galaxy',
    sourceType: 'database', url: 'https://simbad.cds.unistra.fr/simbad/sim-id?Ident=M31',
    host: 'simbad.cds.unistra.fr', date: '2025-01-01', extra: {}
  };
}
function wiki(title, body, url) {
  return {
    title: title, excerpt: body || '', sourceType: 'encyclopedia',
    url: url || ('https://en.wikipedia.org/wiki/' + encodeURIComponent(title)),
    host: 'en.wikipedia.org', extra: {}
  };
}
function fakeSearch(items) {
  return function () {
    return Promise.resolve({ items: items.slice(), calls: 1, errors: [], truncated: false });
  };
}
function appendResearch(ans, rec) {
  var secs = R.toSections(rec);
  ans.sections = (ans.sections || []).concat(secs);
  ans.meta = ans.meta || {};
  ans.meta.research = { subQuestions: ((rec.plan && rec.plan.subs) || []).length };
  AC.attachKnowledgeCitations(ans);
  AC.reconcileCitations(ans);
  var gate = AC.evidenceGate(ans);
  ans.meta.evidenceGate = gate;
  ans.meta.evidenceStatus = gate.status;
  return gate;
}
function newAnswer(q) {
  return AC.buildAnswer(q, {}, AC.defaultConfig());
}

/* 1. 空 terms 不再无条件放行 */
var d1 = {};
var r1 = R.rank([
  paper('A real cosmology paper'),
  wiki('Cooking pasta', 'recipe and kitchen steps')
], { terms: [], diag: d1 });
ok('空 terms：天文论文按上下文信号保留', r1.some(function (x) { return x.sourceKind === 'research_paper'; }),
  r1.map(function (x) { return x.sourceKind; }).join(','));
ok('空 terms：无法判断的来源不进入证据集合',
  !r1.some(function (x) { return x.title === 'Cooking pasta'; }) &&
  (d1.unknown || []).some(function (x) { return x.title === 'Cooking pasta'; }));

/* 2. TENSION 消歧义页排除 */
var r2 = R.rank([wiki('TENSION', 'TENSION 可以指：一种心理紧张状态；歌曲；电影。')], { terms: ['哈勃', '张力'] });
ok('TENSION 消歧义页被排除', r2.length === 0 && r2[0] === undefined);

/* 3. 人物页排除 */
var d3 = {};
var r3 = R.rank([wiki('洪天祥', '洪天祥（1979年出生），香港演员、歌手。')], { terms: ['哈勃', '张力'], diag: d3 });
ok('人物页排除出有效证据', r3.length === 0 && (d3.excluded || []).length === 1 && d3.excluded[0].sourceKind === 'person');

/* 4. 软件/公司/娱乐来源排除 */
var junk = [
  { title: 'Astrum app', excerpt: 'software download for desktop', sourceType: 'encyclopedia', url: 'https://example.com/app', host: 'example.com' },
  { title: 'Hubble Inc', excerpt: 'company profile and products', sourceType: 'encyclopedia', url: 'https://example.com/company', host: 'example.com' },
  { title: 'Black Hole (song)', excerpt: 'song album lyrics band', sourceType: 'encyclopedia', url: 'https://example.com/song', host: 'example.com' }
];
var d4 = {};
var r4 = R.rank(junk.map(function (x) { return Object.assign({ sourceType: 'encyclopedia' }, x); }), { terms: ['black hole'], diag: d4 });
ok('软件/公司/娱乐来源排除', r4.length === 0 && (d4.excluded || []).length === 3,
  (d4.excluded || []).map(function (x) { return x.sourceKind; }).join(','));

/* 5. Wikipedia 普通主题页不能单独支撑结论 */
var r5 = R.rank([wiki('Hubble tension', 'Hubble tension is a discrepancy in H0 measurements. 哈勃 张力 测量 争议')],
  { terms: ['哈勃', '张力', '测量'] });
ok('维基普通页仅辅助、不参与结论',
  r5.length === 1 && r5[0].relevanceStatus === 'partial' && r5[0].eligibleForConclusion === false &&
  r5[0].sourceKind === 'encyclopedia');

/* 6/7. 无合格证据 / 只有 unknown -> evidenceGate 阻断 */
var q = '哈勃张力争议的两派测量结论及论文证据';
R.run(q, { intent: 'cosmos', entityName: '哈勃张力', entityEn: 'Hubble tension', searchFn: fakeSearch(junk) })
  .then(function (rec) {
    ok('无合格来源：正式证据为空', rec.evidence.length === 0, String(rec.evidence.length));
    ok('无合格来源：标记 EVIDENCE_INSUFFICIENT', rec.evidenceStatus === 'EVIDENCE_INSUFFICIENT', rec.evidenceStatus);
    var secs = R.toSections(rec);
    var web = secs.filter(function (s) { return s.kind === 'web'; });
    ok('无合格来源：证据面板不出现虚假条目',
      web.length === 1 && (web[0].items || []).length === 0, String(web.length));
    ok('无合格来源：诊断区记录原因',
      secs.some(function (s) { return s.kind === 'evidence-diagnostic' && (s.excluded || []).concat(s.unknown || []).length; }));

    var ans6 = newAnswer(q);
    var g6 = appendResearch(ans6, rec);
    ok('evidenceGate：无合格证据阻断', g6.status === 'EVIDENCE_INSUFFICIENT', g6.status);

    /* 7. 只有 unknown */
    var unknownItems = [{
      title: 'Random page', excerpt: 'nothing related here', sourceType: 'encyclopedia',
      url: 'https://example.org/x', host: 'example.org', extra: {}
    }];
    return R.run(q, { intent: 'cosmos', searchFn: fakeSearch(unknownItems) });
  })
  .then(function (rec7) {
    var ans7 = newAnswer(q);
    var g7 = appendResearch(ans7, rec7);
    ok('evidenceGate：仅 unknown 阻断', g7.status === 'EVIDENCE_INSUFFICIENT' && g7.unknownEvidenceCount >= 1, g7.status);
    return null;
  });

/* 8/9. 仅本地知识库 -> PARTIAL；本地引用默认 UNVERIFIED */
var ans8 = newAnswer('哈勃张力是什么？');
var localRecs = (ans8.meta && ans8.meta.knowledgeCitations) || [];
ok('仅本地知识库：证据状态 PARTIAL', ans8.meta.evidenceStatus === 'PARTIAL', ans8.meta.evidenceStatus);
ok('本地知识引用 origin=local_knowledge', localRecs.length > 0 && localRecs.every(function (r) { return r.origin === 'local_knowledge'; }),
  String(localRecs.length));
ok('本地知识引用默认 UNVERIFIED',
  localRecs.length > 0 && localRecs.every(function (r) { return r.verificationStatus === 'unverified'; }));
ok('正文可追溯 evidenceId（citeIds）',
  (ans8.sections || []).some(function (s) { return s.kind === 'evidence' && s.citeIds && s.citeIds.length; }));

/* 10. 正文 citation 与 evidenceId 对账 */
var ans10 = newAnswer('哈勃张力是什么？');
ok('本地引用对账通过', ans10.meta.citationAudit && ans10.meta.citationAudit.ok === true,
  ans10.meta.citationAudit && ans10.meta.citationAudit.note);
ans10.sections.push({ kind: 'analysis', paragraphs: [{ text: '未知引用 [E999] 不应通过。' }] });
AC.reconcileCitations(ans10);
ok('未知 evidenceId 被检出', (ans10.meta.citationAudit.unknownRefs || []).indexOf('E999') >= 0);
ok('对账失败降低整体证据状态', ans10.meta.citationAudit.ok === false && ans10.meta.evidenceStatus === 'UNVERIFIED',
  ans10.meta.evidenceStatus);

/* 11. 已排除来源不得进入正文正式引用 */
var excludedAns = {
  intent: 'cosmos',
  sections: [
    { kind: 'web', items: [{ evidenceId: 'E1', title: 'TENSION', relevanceStatus: 'off-topic', exclusionReason: '消歧义页', sourceKind: 'disambiguation', eligibleForConclusion: false }] },
    { kind: 'analysis', paragraphs: [{ text: '正文错误引用 [E1]。' }] }
  ],
  meta: {}
};
AC.reconcileCitations(excludedAns);
ok('已排除来源被引用 -> 对账失败', excludedAns.meta.citationAudit.ok === false &&
  excludedAns.meta.citationAudit.rejectedCited.indexOf('E1') >= 0);

/* 12. 有效论文 + 天文数据库来源正常通过 */
var good = [paper('SH0ES H0 measurement', 'p1'), paper('Planck H0 constraints', 'p2'), simbad('M31')];
R.run(q, { intent: 'cosmos', entityName: '哈勃张力', entityEn: 'Hubble tension', searchFn: fakeSearch(good) })
  .then(function (rec12) {
    ok('有效论文/数据库来源被保留', rec12.evidence.length >= 2, String(rec12.evidence.length));
    ok('有效来源可入结论', rec12.evidence.some(function (e) { return e.eligibleForConclusion; }));
    var ans12 = newAnswer(q);
    var g12 = appendResearch(ans12, rec12);
    ok('evidenceGate：合格证据不被阻断',
      g12.status === 'PARTIAL' || g12.status === 'VERIFIED', g12.status);

    /* 真实 Agent 主链路：ask 等价 buildAnswer -> detectIntent -> compose -> finalize -> criticReview */
    var ansE2E = newAnswer('为什么哈勃常数测量会存在争议？');
    ok('E2E：旧 Critic 接口保留 5 项 checks', ansE2E.meta.review && ansE2E.meta.review.checks.length === 5);
    ok('E2E：旧 verdict 字段保留', !!(ansE2E.meta.review && ansE2E.meta.review.verdict));
    ok('E2E：逻辑自洽与证据充分性分离',
      ansE2E.meta.review.logicalConsistency !== undefined &&
      ansE2E.meta.review.evidenceSufficiency !== undefined);
    ok('E2E：答案 meta 携带 evidenceGate',
      !!(ansE2E.meta.evidenceGate && ansE2E.meta.evidenceGate.status) &&
      ansE2E.meta.review.evidenceSufficiency === ansE2E.meta.evidenceGate.status,
      ansE2E.meta.evidenceStatus);

    /* 兼容：简单问答 */
    var small = newAnswer('你好');
    ok('兼容：问候不崩溃且不适用证据门禁', small.intent === 'smalltalk' && small.meta.evidenceStatus === 'NOT_APPLICABLE',
      small.meta.evidenceStatus);

    /* 兼容：普通参数问答仍正常 */
    var jup = newAnswer('木星有多大？');
    ok('兼容：普通问答正常返回', jup.sections.length > 0 && !!jup.meta.review);

    /* 离线/来源不可用：不伪造成功 */
    return R.run(q, {
      intent: 'cosmos',
      searchFn: function () { return Promise.resolve({ items: [], calls: 1, errors: [{ name: 'wikipedia', kind: 'timeout', msg: 'offline' }], truncated: false }); }
    });
  })
  .then(function (recOff) {
    var ansOff = newAnswer(q);
    var gOff = appendResearch(ansOff, recOff);
    ok('离线/来源不可用：不伪造证据', recOff.evidence.length === 0 && gOff.status === 'EVIDENCE_INSUFFICIENT', gOff.status);

    /* 多轮追问：第二次提问仍可生成答案 */
    var t1 = newAnswer('哈勃张力是什么？');
    var t2 = newAnswer('那它和暗能量有什么关系？');
    ok('多轮追问不崩溃', t1.sections.length > 0 && t2.sections.length > 0);
    return null;
  })
  .then(function () {
    console.log('\nRESULT ' + pass + '/' + (pass + fail));
    process.exit(fail ? 1 : 0);
  })
  .catch(function (err) {
    console.log('FAIL | 未捕获异常: ' + (err && err.stack || err));
    process.exit(1);
  });
