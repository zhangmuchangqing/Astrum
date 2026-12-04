/* ASTRUM P0-02-R1 · OpenAlex 429 恢复机制自动化测试（可控 Mock，不冒充真实 API）。
 * 覆盖：Retry-After 秒/日期/缺失/异常、429 后成功、连续 429、5xx、超时、预算、并发上限、缓存命中。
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
  'core/astro.js', 'core/runtime.js', 'core/agents.js', 'core/sources.js'
].forEach(function (f) { require(path.join(ROOT, f)); });
var S = global.Sources, AV = S.AVAILABILITY;
var pass = 0, fail = 0, origFetch = global.fetch;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}
function resp(status, body, headers) {
  headers = headers || {};
  return {
    ok: status >= 200 && status < 300, status: status,
    headers: { get: function (k) { return headers[String(k).toLowerCase()] != null ? headers[String(k).toLowerCase()] : null; } },
    text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); },
    json: function () { return Promise.resolve(typeof body === 'string' ? JSON.parse(body) : body); }
  };
}
function install(handler) {
  global.fetch = function (url, opts) { return Promise.resolve(handler(url, opts)); };
}

(async function () {
  /* 1. Retry-After 解析 */
  ok('Retry-After 秒数', S.retryAfterMs('2') === 2000, String(S.retryAfterMs('2')));
  ok('Retry-After 缺失为 0', S.retryAfterMs(null) === 0);
  ok('Retry-After 异常不崩溃', S.retryAfterMs('abc') === 0);
  var future = new Date(Date.now() + 3000).toUTCString();
  var dateMs = S.retryAfterMs(future);
  ok('Retry-After HTTP 日期', dateMs > 0 && dateMs <= 4000, String(dateMs));

  /* 2. 429 后重试成功 */
  var calls = 0;
  install(function () {
    calls++;
    if (calls === 1) return resp(429, { error: 'rate' }, { 'retry-after': '0' });
    return resp(200, { results: [{ id: 'W1' }] });
  });
  var data = await S.fetchJSONBackoff('https://api.openalex.org/works?x=1', 3000);
  ok('429 后重试成功', calls === 2 && data.results.length === 1, 'calls=' + calls);

  /* 3. 连续 429 达到上限后停止 */
  calls = 0;
  install(function () { calls++; return resp(429, { error: 'rate' }, { 'retry-after': '0' }); });
  var e429 = null;
  try { await S.fetchJSONBackoff('https://api.openalex.org/works?x=2', 3000); } catch (e) { e429 = e; }
  ok('连续 429 只重试一次', calls === 2, 'calls=' + calls);
  ok('连续 429 保留 RATE_LIMITED', e429 && S.availabilityOf(e429) === AV.RATE_LIMITED && e429.status === 429);

  /* 4. 5xx 不重试 */
  calls = 0;
  install(function () { calls++; return resp(500, { error: 'server' }); });
  var e500 = null;
  try { await S.fetchJSONBackoff('https://api.openalex.org/works?x=3', 3000); } catch (e) { e500 = e; }
  ok('5xx 不重试', calls === 1 && e500.status === 500, 'calls=' + calls);

  /* 5. 超时分类 */
  global.fetch = function () { return Promise.reject({ name: 'AbortError', message: 'aborted' }); };
  var eTo = null;
  try { await S.fetchJSONBackoff('https://api.openalex.org/works?x=4', 100); } catch (e) { eTo = e; }
  ok('超时保留 TIMEOUT', eTo && S.availabilityOf(eTo) === AV.TIMEOUT);

  /* 6. 请求预算耗尽：不发请求，标记 truncated */
  calls = 0;
  install(function () { calls++; return resp(200, { results: [] }); });
  S.resetHealth();
  var budget = await S.searchMany(['Hubble tension'], { types: ['paper'], maxCalls: 0, budgetMs: 50, skipCache: true, internal: true });
  ok('预算/调用上限耗尽不请求', calls === 0 && budget.truncated === true, 'calls=' + calls);

  /* 7. 并发上限：最多 2 个端点同时执行 */
  var active = 0, maxActive = 0;
  global.fetch = function () {
    active++; maxActive = Math.max(maxActive, active);
    return new Promise(function (res) {
      setTimeout(function () { active--; res(resp(503, 'unavailable')); }, 30);
    });
  };
  S.resetHealth();
  await S.searchMany(['concurrency probe'], { types: ['paper'], maxCalls: 2, budgetMs: 5000, skipCache: true, internal: true });
  ok('并发不超过 maxCalls', maxActive <= 2, 'maxActive=' + maxActive);

  /* 8. 成功解析 OpenAlex 论文元数据 */
  install(function () {
    return resp(200, { results: [{
      id: 'https://openalex.org/W1', title: 'Hubble tension review',
      doi: 'https://doi.org/10.1088/1361-6382/ac086d',
      publication_date: '2021-07-09',
      authorships: [{ author: { display_name: 'Di Valentino' } }, { author: { display_name: 'Mena' } }],
      abstract_inverted_index: { Hubble: [0], tension: [1] },
      primary_location: { source: { display_name: 'Classical and Quantum Gravity' } },
      cited_by_count: 100, type: 'article'
    }] });
  });
  var papers = await S.openAlex('Hubble tension');
  ok('OpenAlex 成功解析论文', papers.length === 1 && papers[0].doi === '10.1088/1361-6382/ac086d' &&
    papers[0].authors.length === 2 && papers[0].sourceType === 'paper',
    papers.length ? papers[0].doi : 'none');

  /* 9. OpenAlex 429 后恢复并返回论文 */
  calls = 0;
  install(function () {
    calls++;
    if (calls === 1) return resp(429, 'rate', { 'retry-after': '0' });
    return resp(200, { results: [{ title: 'Recovered paper', doi: 'https://doi.org/10.1/ok',
      publication_date: '2024-01-01', authorships: [{ author: { display_name: 'A' } }],
      abstract_inverted_index: { Recovered: [0], paper: [1] } }] });
  });
  var recovered = await S.openAlex('Hubble tension');
  ok('OpenAlex 429 后恢复', calls === 2 && recovered.length === 1 && recovered[0].title === 'Recovered paper',
    'calls=' + calls);

  /* 10. 缓存命中不重复请求 */
  calls = 0;
  install(function (url) {
    if (String(url).indexOf('openalex') >= 0) { calls++; return resp(200, { results: [{ title: 'Cached paper', doi: 'https://doi.org/10.1/cache', publication_date: '2024-01-01',
      abstract_inverted_index: { Cached: [0], paper: [1] } }] }); }
    return resp(503, 'unavailable');
  });
  S.resetHealth();
  var q1 = await S.searchMany(['cache probe'], { types: ['paper'], maxCalls: 8, budgetMs: 5000, internal: true });
  var firstCalls = calls;
  var q2 = await S.searchMany(['cache probe'], { types: ['paper'], maxCalls: 8, budgetMs: 5000, internal: true });
  ok('缓存命中不重复请求 OpenAlex', calls === firstCalls && q1.items.length === 1 && q2.items.length === 1,
    'calls=' + calls + ' first=' + firstCalls);

  global.fetch = origFetch;
  console.log('\nRESULT ' + pass + '/' + (pass + fail));
  process.exitCode = fail ? 1 : 0;
})().catch(function (e) {
  global.fetch = origFetch;
  console.log('FAIL | 未捕获异常: ' + (e && e.stack || e));
  process.exitCode = 1;
});
