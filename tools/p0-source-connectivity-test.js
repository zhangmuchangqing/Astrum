/* ASTRUM · P0-01 真实来源连通性/分类回归（离线）
 * 只验证错误分类、解析与降级，不联网、不伪造来源数据。
 */
'use strict';
var path = require('path');
var ROOT = path.resolve(__dirname, '..');
global.window = global;
global.localStorage = {
  _d: {}, getItem: function (k) { return this._d[k] || null; },
  setItem: function (k, v) { this._d[k] = v; }, removeItem: function (k) { delete this._d[k]; }
};
['data/catalog.js', 'data/knowledge.js', 'data/bodies.js', 'data/places.js',
  'core/astro.js', 'core/runtime.js', 'core/agents.js', 'core/sources.js',
  'core/evidence.js', 'core/research.js', 'core/simbad.js'
].forEach(function (f) { require(path.join(ROOT, f)); });

var S = global.Sources, A = global.AstroEvidence, R = global.Research, AC = global.AgentCore, SB = global.Simbad;
var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}
var AV = S.AVAILABILITY;

/* 1. 统一可用性分类 */
ok('401 -> AUTH_REQUIRED', S.availabilityOf({ status: 401 }) === AV.AUTH_REQUIRED);
ok('403 -> ACCESS_DENIED', S.availabilityOf({ status: 403 }) === AV.ACCESS_DENIED);
ok('429 -> RATE_LIMITED', S.availabilityOf({ status: 429 }) === AV.RATE_LIMITED);
ok('timeout -> TIMEOUT', S.availabilityOf({ name: 'AbortError' }) === AV.TIMEOUT);
ok('fetch failed -> NETWORK_ERROR', S.availabilityOf(new TypeError('fetch failed')) === AV.NETWORK_ERROR);
ok('parse -> INVALID_RESPONSE', S.availabilityOf(new Error('Unexpected token in JSON')) === AV.INVALID_RESPONSE);
ok('empty -> NO_RESULTS', S.availabilityOf({ cls: { kind: 'empty', msg: '无匹配结果' } }) === AV.NO_RESULTS);
ok('未配置 ADS -> NOT_CONFIGURED',
  S.availabilityOf({ cls: { kind: 'auth', msg: '未配置 ADS Token', availability: AV.NOT_CONFIGURED } }) === AV.NOT_CONFIGURED);
ok('403 不再归为 auth', S.classifyError({ status: 403 }).kind === 'access_denied',
  S.classifyError({ status: 403 }).kind);
ok('401 保持 auth', S.classifyError({ status: 401 }).kind === 'auth');

/* 2. SIMBAD 解析（真实 TAP 结构样本） */
var sample = {
  metadata: [{ name: 'main_id' }, { name: 'ra' }, { name: 'dec' }, { name: 'otype' }, { name: 'plx_value' }],
  data: [['M  31', 10.6847, 41.2687, 'AGN', null]]
};
var info = SB.parse(sample);
ok('SIMBAD TAP 解析', info && info.id === 'M  31' && Math.abs(info.ra - 10.6847) < 1e-6, JSON.stringify(info));
ok('SIMBAD 空结果 -> null', SB.parse({ metadata: [{ name: 'main_id' }], data: [] }) === null);
ok('SIMBAD INVALID_RESPONSE', SB.parse({ foo: 1 }) === null);

/* 3. SIMBAD 错误分类 */
ok('SIMBAD TLS 分类', SB.classifyFailure(new Error('certificate has expired')).code === 'TLS_ERROR');
ok('SIMBAD HTTP 分类', SB.classifyFailure(new Error('HTTP 500'), 500).code === 'HTTP_ERROR');
ok('SIMBAD 超时分类', SB.classifyFailure({ name: 'AbortError', message: 'aborted' }).code === 'TIMEOUT');
ok('SIMBAD 网络分类', SB.classifyFailure(new TypeError('fetch failed')).code === 'NETWORK_ERROR');

/* 4. arXiv XML 解析（Atom 样本） */
var xml = '<feed><entry><id>http://arxiv.org/abs/2501.01234v1</id>' +
  '<published>2025-01-02T00:00:00Z</published><title>Hubble tension review</title>' +
  '<summary>We review Hubble tension measurements.</summary>' +
  '<author><name>Riess A.</name></author></entry></feed>';
var ax = S.parseArxivXml(xml);
ok('arXiv XML 解析为论文', ax.length === 1 && ax[0].sourceType === 'paper' && ax[0].extra.arxivId === '2501.01234v1',
  ax.length ? ax[0].extra.arxivId : 'none');
ok('arXiv 元数据含作者与题名', ax[0].authors[0] === 'Riess A.' && /Hubble/.test(ax[0].title));

/* 5. Wikipedia 消歧义/人物识别 */
ok('维基消歧义页识别', A.classifySourceKind({
  title: 'TENSION', excerpt: 'TENSION 可以指：歌曲、电影、心理状态。',
  url: 'https://en.wikipedia.org/wiki/TENSION', sourceType: 'encyclopedia'
}) === 'disambiguation');
ok('维基人物页识别', A.classifySourceKind({
  title: '洪天祥', excerpt: '洪天祥（1979年出生），香港演员、歌手。',
  url: 'https://zh.wikipedia.org/wiki/洪天祥', sourceType: 'encyclopedia'
}) === 'person');

/* 6. 中文问题 + 英文论文跨语言相关性 */
var d = {};
var kept = R.rank([{
  title: 'In the realm of the Hubble tension—a review of solutions',
  excerpt: 'Hubble tension H0 measurements distance ladder review',
  sourceType: 'paper', url: 'https://doi.org/10.1088/1361-6382/ac086d',
  host: 'doi.org', doi: '10.1088/1361-6382/ac086d', extra: {}
}], { terms: ['哈勃', '张力', 'hubble', 'tension'], question: '哈勃张力争议', diag: d });
ok('跨语言论文判为 relevant 且可入结论',
  kept.length === 1 && kept[0].relevanceStatus === 'relevant' && kept[0].eligibleForConclusion === true,
  kept.length ? kept[0].relevanceStatus : 'none');

/* 7. 来源失败降级：不得把认证/网络失败当成内容相关 */
R.run('哈勃张力争议的测量结论', {
  intent: 'cosmos', entityName: '哈勃张力', entityEn: 'Hubble tension',
  searchFn: function () {
    return Promise.resolve({ items: [], calls: 3, truncated: false, errors: [
      { endpoint: 'ads', kind: 'auth', msg: '未配置 ADS Token', availability: AV.NOT_CONFIGURED },
      { endpoint: 'arxiv', kind: 'access_denied', msg: '访问被拒绝（403）', availability: AV.ACCESS_DENIED },
      { endpoint: 'wikimedia', kind: 'timeout', msg: '请求超时', availability: AV.TIMEOUT }
    ] });
  }
}).then(function (rec) {
  ok('全部来源失败 -> 证据为空', rec.evidence.length === 0, String(rec.evidence.length));
  ok('全部来源失败 -> EVIDENCE_INSUFFICIENT', rec.evidenceStatus === 'EVIDENCE_INSUFFICIENT', rec.evidenceStatus);
  var ans = AC.buildAnswer('哈勃张力争议的测量结论', {}, AC.defaultConfig());
  ans.sections = (ans.sections || []).concat(R.toSections(rec));
  ans.meta = ans.meta || {};
  ans.meta.research = { subQuestions: 1 };
  AC.attachKnowledgeCitations(ans);
  var gate = AC.evidenceGate(ans);
  ok('来源失败 + 本地知识 -> 不得 VERIFIED',
    gate.status === 'EVIDENCE_INSUFFICIENT' || gate.status === 'PARTIAL', gate.status);

  /* 8. 多来源混合：真实论文 + 维基 + unknown */
  return R.run('哈勃张力测量', {
    intent: 'cosmos', entityName: '哈勃张力', entityEn: 'Hubble tension',
    searchFn: function () {
      return Promise.resolve({ items: [
        { title: 'SH0ES H0 measurement', excerpt: 'Hubble tension distance ladder H0', sourceType: 'paper',
          url: 'https://doi.org/10.3847/1538-4357/abc', host: 'doi.org', doi: '10.3847/1538-4357/abc', extra: {} },
        { title: 'Hubble tension', excerpt: '哈勃张力 测量 争议', sourceType: 'encyclopedia',
          url: 'https://en.wikipedia.org/wiki/Hubble_tension', host: 'en.wikipedia.org', extra: {} },
        { title: 'Random blog', excerpt: 'unrelated text', sourceType: 'encyclopedia',
          url: 'https://example.org/blog', host: 'example.org', extra: {} }
      ], calls: 1, truncated: false, errors: [] });
    }
  });
}).then(function (rec2) {
  ok('混合来源：论文保留', rec2.evidence.some(function (e) { return e.sourceKind === 'research_paper' && e.eligibleForConclusion; }));
  ok('混合来源：维基仅辅助', rec2.evidence.some(function (e) { return e.sourceKind === 'encyclopedia' && !e.eligibleForConclusion; }));
  ok('混合来源：unknown 不入证据', !rec2.evidence.some(function (e) { return e.title === 'Random blog'; }));
  console.log('\nRESULT ' + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
}).catch(function (e) {
  console.log('FAIL | 未捕获异常: ' + (e && e.stack || e));
  process.exit(1);
});
