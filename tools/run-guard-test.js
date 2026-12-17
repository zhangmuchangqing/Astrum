/* ASTRUM · 旧响应/取消/跨 Profile 防护离线测试（UX-03 T3） */
'use strict';
var path = require('path');
var ROOT = path.resolve(__dirname, '..');
global.window = global;
require(path.join(ROOT, 'core/run-guard.js'));
var G = global.AstroRunGuard;

var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}
ok('AstroRunGuard 已加载', !!G && typeof G.create === 'function');

var profile = 'p1';
var guard = G.create(function () { return profile; });
var a = guard.begin();
ok('首次 token 有效', guard.isCurrent(a) === true && guard.current() === a);
var b = guard.begin();
ok('新请求后旧 token 失效（旧响应晚到被隔离）', guard.isCurrent(a) === false && guard.isCurrent(b) === true);
var c = guard.begin();
ok('连续 begin 旧响应继续失效', guard.isCurrent(b) === false && guard.isCurrent(c) === true);
guard.invalidate();
ok('invalidate 后旧 token 全部失效', guard.isCurrent(c) === false && guard.current() === null);

/* 跨 Profile：token 绑定发起时档案 */
var tokenP1 = guard.begin();
profile = 'p2';
ok('切换 Profile 后旧请求 token 失效', guard.isCurrent(tokenP1) === false);
var tokenP2 = guard.begin();
ok('新 Profile 新 token 有效', guard.isCurrent(tokenP2) === true && tokenP2.profileId === 'p2');

/* 取消后旧响应不得通过 */
var tokenCancel = guard.begin();
guard.cancelActive();
ok('取消后等待中的旧响应不能通过 isCurrent', guard.isCurrent(tokenCancel) === false);
var tokenAfter = guard.begin();
ok('取消后新请求开启新代次', guard.isCurrent(tokenAfter) === true && guard.isCurrent(tokenCancel) === false);

console.log('\nRESULT ' + pass + '/' + (pass + fail));
process.exitCode = fail ? 1 : 0;
