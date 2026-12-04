/* ASTRUM P0-02-R1 · 科研证据字段自动化测试（固定真实样本，不联网）。 */
'use strict';
var path = require('path');
var ROOT = path.resolve(__dirname, '..');
global.window = global;
global.localStorage = { _d: {}, getItem: function (k) { return this._d[k] || null; }, setItem: function (k, v) { this._d[k] = v; }, removeItem: function (k) { delete this._d[k]; } };
['data/catalog.js', 'data/knowledge.js', 'data/bodies.js', 'data/places.js',
  'core/astro.js', 'core/runtime.js', 'core/agents.js', 'core/sources.js',
  'core/evidence.js', 'core/research.js'
].forEach(function (f) { require(path.join(ROOT, f)); });
var S = global.Sources, R = global.Research, A = global.AstroEvidence;
var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}

var atom = '<feed><entry><id>http://arxiv.org/abs/2307.02434v1</id>' +
  '<published>2023-07-05T00:00:00Z</published>' +
  '<title>The tension in the absolute magnitude of Type Ia supernovae</title>' +
  '<summary>We revisit the calibration of Type Ia supernovae and the Hubble tension.</summary>' +
  '<author><name>David Camarena</name></author><author><name>Valerio Marra</name></author>' +
  '</entry></feed>';

var parsed = S.parseArxivXml(atom);
ok('arXiv 解析返回 1 条', parsed.length === 1);
var item = parsed[0];
ok('arXiv ID 保留', item.extra.arxivId === '2307.02434v1', item.extra.arxivId);
ok('arXiv 摘要保留', /Hubble tension/.test(item.excerpt));
ok('arXiv 链接为 https', /^https:\/\//.test(item.url), item.url);
ok('arXiv pdfUrl 真实派生', item.extra.pdfUrl === 'https://arxiv.org/pdf/2307.02434v1', item.extra.pdfUrl);

var view = R.toViewItem(item);
ok('证据视图 arxivId', view.arxivId === '2307.02434v1', view.arxivId);
ok('证据视图 abstract', /Hubble tension/.test(view.abstract || ''));
ok('证据视图 evidenceType=abstract', view.evidenceType === 'abstract', view.evidenceType);
ok('证据视图 pdfUrl', /arxiv\.org\/pdf\//.test(view.pdfUrl || ''), view.pdfUrl);
ok('证据视图 sourceUrl 为真实来源', /arxiv\.org\/abs\/2307\.02434/.test(view.url || ''), view.url);
ok('证据视图无 DOI 时不伪造', view.doi === '', JSON.stringify(view.doi));

var oa = {
  title: 'The Hubble Tension and Early Dark Energy', doi: '10.1146/annurev-nucl-111422-024107',
  url: 'https://doi.org/10.1146/annurev-nucl-111422-024107', host: 'openalex.org',
  date: '2023-08-24', sourceType: 'paper', excerpt: 'We review early dark energy solutions to the Hubble tension.',
  authors: ['Marc Kamionkowski', 'Adam G. Riess'], extra: {}
};
var ov = R.toViewItem(oa);
ok('OpenAlex DOI 保留', ov.doi === '10.1146/annurev-nucl-111422-024107', ov.doi);
ok('OpenAlex 作者保留', ov.authors.length === 2 && ov.authors[1] === 'Adam G. Riess');
ok('OpenAlex 无 arXiv ID 不伪造', ov.arxivId === '', JSON.stringify(ov.arxivId));
ok('OpenAlex 摘要不被当全文', ov.evidenceType === 'abstract', ov.evidenceType);

var full = Object.assign({}, oa, { flags: ['fulltext'], evidenceType: 'fulltext' });
ok('全文标记保持 fulltext', R.toViewItem(full).evidenceType === 'fulltext', R.toViewItem(full).evidenceType);

var dbItem = { title: 'M 31', url: 'https://simbad.harvard.edu/...', host: 'simbad.harvard.edu', sourceType: 'database', excerpt: 'RA 10.68 Dec 41.27' };
var dv = R.toViewItem(dbItem);
ok('天文数据库记录类型保留', dv.sourceType === 'database' && dv.arxivId === '');

var ev = A.fromSourceItem(item, { retrievedAt: '2026-12-03T00:00:00Z' });
ok('证据记录内容含 arXiv ID', ev && ev.content && ev.content.arxivId === '2307.02434v1', ev && ev.content && ev.content.arxivId);
ok('证据记录摘要非全文', ev && ev.content && ev.content.excerpt && ev.provenance && ev.provenance.abstractOnly === true);

(async function () {
  var rec = await R.run('哈勃张力', {
    intent: 'cosmos', entityName: '哈勃张力', entityEn: 'Hubble tension',
    searchFn: function () {
      return Promise.resolve({ items: [item, oa], calls: 1, errors: [] });
    }
  });
  var ids = (rec.evidence || []).map(function (e) { return e.evidenceId; });
  ok('evidenceId 全部存在', ids.length === 2 && ids.every(Boolean), JSON.stringify(ids));
  ok('evidenceId 唯一且稳定', new Set(ids).size === ids.length, JSON.stringify(ids));
  ok('证据字段随研究输出保留', (rec.evidence || []).some(function (e) {
    return e.extra && e.extra.arxivId === '2307.02434v1' && e.excerpt;
  }));

  console.log('\nRESULT ' + pass + '/' + (pass + fail));
  process.exitCode = fail ? 1 : 0;
})().catch(function (e) {
  console.log('FAIL | 未捕获异常: ' + (e && e.stack || e));
  process.exitCode = 1;
});
