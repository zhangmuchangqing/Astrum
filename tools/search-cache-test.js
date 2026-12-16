/* ASTRUM · 搜索缓存验收测试（任务 1 / T1-1）
 *
 * 覆盖：
 *  - AstroSearchCache LRU 命中、淘汰、清空与容量上限；
 *  - searchMany 重复查询命中内存缓存，第 2、3 次耗时 < 5ms 且不重复请求端点；
 *  - skipCache / signal 调用绕过缓存，保持既有失效与取消语义。
 *
 * 用法：node tools/search-cache-test.js
 */
'use strict';
var path = require('path');
var ROOT = path.resolve(__dirname, '..');

global.window = global;
global.localStorage = {
  _d: {},
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
  setItem: function (k, v) { this._d[k] = String(v); },
  removeItem: function (k) { delete this._d[k]; }
};

require(path.join(ROOT, 'core/cache.js'));
require(path.join(ROOT, 'core/sources-search.js'));

var Cache = global.AstroSearchCache;
var SS = global.AstroSourceSearch;
var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}

(async function main() {
  ok('AstroSearchCache 已加载', typeof Cache === 'function' && typeof Cache.prototype.get === 'function');
  ok('AstroSourceSearch.debounce 已暴露', typeof SS.debounce === 'function');

  /* LRU 基本行为 */
  var lru = new Cache(2);
  lru.set('a', 1);
  lru.set('b', 2);
  ok('LRU 命中移为最近使用', lru.get('a') === 1);
  lru.set('c', 3);
  ok('LRU 超出容量淘汰最久未用', lru.has('b') === false && lru.has('a') === true && lru.has('c') === true,
    'keys=' + lru.keys().join(','));
  ok('LRU size 正确', lru.size() === 2);
  lru.clear();
  ok('LRU 清空', lru.size() === 0 && lru.get('a') === null);

  var shared = new Cache(3);
  Cache.shared = shared;
  Cache.set('k', { v: 1 });
  ok('共享实例 get/set 可用', Cache.get('k') && Cache.get('k').v === 1);
  Cache.clear();
  ok('共享实例 clear 可用', Cache.size() === 0);

  /* searchMany 缓存命中 */
  var calls = 0;
  var ep = {
    id: 'mock', name: 'Mock', types: ['paper'], priority: 1,
    fn: function (q) {
      calls++;
      return Promise.resolve([{
        title: 'Paper ' + q, url: 'https://example.org/' + calls, host: 'example.org',
        sourceType: 'paper', date: '2025-01-02', excerpt: 'abstract'
      }]);
    }
  };
  var store = SS.create({
    endpoints: [ep],
    activeEndpoints: function () { return [ep]; },
    classifyError: function (e) { return { kind: 'unknown', msg: String(e && e.message || e) }; },
    availabilityOf: function () { return 'HTTP_ERROR'; },
    adsToken: function () { return ''; },
    setStatus: function () { },
    ERR_KIND: { empty: 'empty' },
    AVAILABILITY: { NOT_CONFIGURED: 'NOT_CONFIGURED', AVAILABLE: 'AVAILABLE', NO_RESULTS: 'NO_RESULTS', HTTP_ERROR: 'HTTP_ERROR' }
  });

  var opts = { types: ['paper'], internal: true, maxCalls: 2, budgetMs: 5000 };
  var t0 = performance.now();
  var r1 = await store.searchMany(['cache probe'], opts);
  var d1 = performance.now() - t0;
  ok('首次检索真实执行', r1 && r1.items && r1.items.length === 1 && calls === 1, 'calls=' + calls + ' ms=' + d1.toFixed(2));

  var t1 = performance.now();
  var r2 = await store.searchMany(['cache probe'], opts);
  var d2 = performance.now() - t1;
  var t2 = performance.now();
  var r3 = await store.searchMany(['cache probe'], opts);
  var d3 = performance.now() - t2;
  ok('重复检索命中内存缓存且不重复请求端点', calls === 1 && r2.items.length === 1 && r3.items.length === 1,
    'calls=' + calls);
  ok('第 2 次检索耗时 < 5ms', d2 < 5, d2.toFixed(3) + 'ms');
  ok('第 3 次检索耗时 < 5ms', d3 < 5, d3.toFixed(3) + 'ms');
  ok('缓存结果标记 cached', r2.cached === true && r3.cached === true);

  /* skipCache 必须绕过内存缓存 */
  var r4 = await store.searchMany(['cache probe'], { types: ['paper'], internal: true, maxCalls: 2, budgetMs: 5000, skipCache: true });
  ok('skipCache 绕过缓存重新请求', calls === 2 && r4.items.length === 1, 'calls=' + calls);

  /* 带 signal 的调用不读写内存缓存，避免绕过取消语义（同时清掉端点级缓存以观察真实调用） */
  store.clearCache();
  calls = 0;
  var ac = new AbortController();
  var r5 = await store.searchMany(['cache probe'], { types: ['paper'], internal: true, maxCalls: 2, budgetMs: 5000, signal: ac.signal });
  ok('带 signal 调用绕过内存缓存', calls === 1 && r5.items.length === 1 && !r5.cached, 'calls=' + calls);

  /* 清空内存缓存与端点缓存后再查重新请求 */
  store.clearCache();
  Cache.clear();
  calls = 0;
  await store.searchMany(['cache probe'], opts);
  ok('清空缓存后重新请求端点', calls === 1, 'calls=' + calls);

  /* 不同查询使用不同键 */
  calls = 0;
  await store.searchMany(['another probe'], opts);
  ok('不同查询不串用缓存', calls === 1, 'calls=' + calls);

  console.log('\nRESULT ' + pass + '/' + (pass + fail));
  process.exitCode = fail ? 1 : 0;
})().catch(function (e) {
  console.log('FAIL | 未捕获异常: ' + (e && e.stack || e));
  process.exitCode = 1;
});
