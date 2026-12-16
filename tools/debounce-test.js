/* ASTRUM · 输入防抖验收测试（任务 1 / T1-4）
 *
 * 覆盖：
 *  - 连续输入 10 次只触发 1 次搜索回调；
 *  - 回调使用最后一次参数与调用上下文；
 *  - cancel 取消待执行调用；flush 立即执行且不会重复触发。
 *
 * 用法：node tools/debounce-test.js
 */
'use strict';
var path = require('path');
var ROOT = path.resolve(__dirname, '..');

global.window = global;
require(path.join(ROOT, 'core/sources-search.js'));
var debounce = global.AstroSourceSearch && global.AstroSourceSearch.debounce;

var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

(async function main() {
  ok('debounce 工具已暴露', typeof debounce === 'function');
  if (typeof debounce !== 'function') { process.exitCode = 1; return; }

  var calls = [];
  var ctx = { name: 'ctx' };
  var fn = debounce(function (v) { calls.push({ v: v, ctx: this }); }, 40);
  for (var i = 0; i < 10; i++) fn.call(ctx, i);
  ok('连续触发后同步阶段尚未执行', calls.length === 0, 'n=' + calls.length);
  await sleep(100);
  ok('连续输入 10 次只触发 1 次', calls.length === 1, 'n=' + calls.length);
  ok('使用最后一次参数', calls.length === 1 && calls[0].v === 9, calls.length ? String(calls[0].v) : 'none');
  ok('保留调用上下文', calls.length === 1 && calls[0].ctx === ctx);

  /* cancel */
  calls = [];
  var fn2 = debounce(function (v) { calls.push(v); }, 30);
  fn2('x');
  fn2('y');
  fn2.cancel();
  await sleep(70);
  ok('cancel 取消待执行调用', calls.length === 0, 'n=' + calls.length);

  /* flush */
  calls = [];
  var fn3 = debounce(function (v) { calls.push(v); }, 60);
  fn3('now');
  fn3.flush();
  ok('flush 立即执行', calls.length === 1 && calls[0] === 'now', 'n=' + calls.length);
  await sleep(100);
  ok('flush 后定时器不重复触发', calls.length === 1, 'n=' + calls.length);

  console.log('\nRESULT ' + pass + '/' + (pass + fail));
  process.exitCode = fail ? 1 : 0;
})().catch(function (e) {
  console.log('FAIL | 未捕获异常: ' + (e && e.stack || e));
  process.exitCode = 1;
});
