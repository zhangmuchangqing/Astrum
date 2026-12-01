/* ASTRUM · P2 #6 API Key 导出安全（低风险加固）测试
 * 覆盖：统一密钥字段探测 hasSecretField（key/apiKey/api_key/token/authorization/secret/password 均命中），
 *       干净配置不误报，字符串与对象两种输入，键存储与导出对象分离。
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

ok('Sources.hasSecretField 存在', !!S && typeof S.hasSecretField === 'function');

/* 各敏感字段名均命中 */
['key', 'apiKey', 'api_key', 'token', 'authorization', 'secret', 'password'].forEach(function (k) {
  ok('命中字段 ' + k, S.hasSecretField('{"' + k + '":"xxx"}') === true);
});

/* 字符串（JSON 文本）与对象两种输入一致 */
ok('对象输入可检出', S.hasSecretField({ key: 'sk-abc' }) === true);
ok('嵌套对象可检出', S.hasSecretField({ settings: { a: 1 }, cfg: { token: 't' } }) === true);

/* 干净配置不误报（导出对象仅 settings/custom/cfg，无密钥字段） */
ok('干净配置不误报', S.hasSecretField({ settings: { theme: 'dark' }, custom: [], cfg: { city: '北京' } }) === false);
ok('普通文本不误报', S.hasSecretField('hello world, monkey business') === false);

/* 键名相似但非敏感（如 keyboard/monkey）不误报 */
ok('keyboard 不误报', S.hasSecretField('{"keyboard":"us"}') === false);

console.log('\nRESULT ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
