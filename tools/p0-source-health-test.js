/* ASTRUM · P0-02 证据/来源失败状态分类与降级测试
 * 覆盖 Sources.classifyError 的每一类失败：限流/认证/未找到/服务端/超时/网络/跨域/解析/未知，
 * 以及 retryable 边界与原始信息保留；并验证来源不可用不会被伪装成"空结果/无相关论文"。
 */
'use strict';
var path = require('path');
var ROOT = path.resolve(__dirname, '..');
global.window = global;
global.localStorage = { _d: {}, getItem: function (k) { return this._d[k] || null; }, setItem: function (k, v) { this._d[k] = v; }, removeItem: function (k) { delete this._d[k]; } };
require(path.join(ROOT, 'core/sources.js'));

var S = global.Sources;
var pass = 0, fail = 0;
function ok(n, c, x) { if (c) { pass++; console.log('PASS | ' + n + (x ? ' | ' + x : '')); } else { fail++; console.log('FAIL | ' + n + (x ? ' | ' + x : '')); } }
function cls(e) { return S.classifyError(e); }

ok('Sources.classifyError 存在', !!S && typeof S.classifyError === 'function');

/* 1. 限流 */
var r = cls({ status: 429 });
ok('429 -> rate_limit（不可重试）', r.kind === 'rate_limit' && r.retryable === false && r.status === 429, r.kind);

/* 2. 认证 */
ok('401 -> auth', cls({ status: 401 }).kind === 'auth');
ok('403 -> access_denied', cls({ status: 403 }).kind === 'access_denied');

/* 3. 未找到 */
ok('404 -> notfound', cls({ status: 404 }).kind === 'notfound');

/* 4. 服务端（可重试） */
var sv = cls({ status: 503 });
ok('5xx -> server（可重试）', sv.kind === 'server' && sv.retryable === true, sv.kind);

/* 5. 超时（可重试） */
var to = cls({ name: 'AbortError' });
ok('AbortError -> timeout（可重试）', to.kind === 'timeout' && to.retryable === true, to.kind);

/* 6. 网络 / 跨域 */
ok('Failed to fetch -> network（可重试）', cls(new Error('Failed to fetch')).kind === 'network' && cls(new Error('Failed to fetch')).retryable === true);
ok('CORS 消息 -> cors', cls(new Error('blocked by CORS policy')).kind === 'cors');

/* 7. 解析失败 */
ok('JSON parse -> parse', cls(new Error('Unexpected token in JSON')).kind === 'parse');

/* 8. 未知 */
var un = cls(new Error('something odd'));
ok('未知 -> unknown（不可重试）', un.kind === 'unknown' && un.retryable === false, un.kind);

/* 9. 原始信息保留 */
ok('保留原始信息(msg/status)', !!r.msg && r.status === 429);

/* 10. 已判定 cls 直通（不重复按 message 猜测） */
ok('预置 cls 直通', cls({ cls: { kind: 'csp', retryable: false } }).kind === 'csp');

/* 11. 明确区分"空结果"与"来源不可用"：empty 是独立 kind（模型/流式层） */
var emptyErr = new Error('模型返回空内容');
emptyErr.cls = { kind: 'empty', msg: '空内容', retryable: false };
ok('空内容识别为 empty（区别于不可用）', cls(emptyErr).kind === 'empty');

console.log('\nRESULT ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
