/* ASTRUM · 设置数据层纯函数测试
 *
 * 覆盖 core/settings-model.js 的默认合并、字段规整、数值边界、
 * 密钥掩码、序列化往返与非法输入降级。不依赖 DOM / localStorage。
 *
 * 用法：node tools/v3-settings-model-test.js
 */
'use strict';
var path = require('path');
var ROOT = path.resolve(__dirname, '..');
require(path.join(ROOT, 'core/settings-model.js'));
var SM = globalThis.AstroSettingsModel;

var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}

ok('模块已加载', !!SM && typeof SM.mergeSettings === 'function');
ok('存储键名契约', SM.KEYS.settingsBase === 'astrum.v2' && SM.KEYS.theme === 'astrum.theme');

/* ---------- 默认值合并 ---------- */
var DEFAULTS = { sourceId: 'local', register: 'auto', depth: 'standard', layers: null };
var m1 = SM.mergeSettings(DEFAULTS, null);
ok('默认合并：空存储取默认值', m1.register === 'auto' && m1.depth === 'standard');
ok('默认合并：不原地修改默认对象', DEFAULTS.register === 'auto' && m1 !== DEFAULTS);
var m2 = SM.mergeSettings(DEFAULTS, { depth: 'deep', showTrace: false });
ok('默认合并：用户值覆盖默认', m2.depth === 'deep' && m2.register === 'auto');
ok('默认合并：保留用户新增字段', m2.showTrace === false);
ok('默认合并：旧伪来源回落 local', SM.mergeSettings(DEFAULTS, { sourceId: 'local-pro' }).sourceId === 'local');
ok('默认合并：local-pop 回落 local', SM.mergeSettings(DEFAULTS, { sourceId: 'local-pop' }).sourceId === 'local');
ok('默认合并：非法 saved 降级为默认', SM.mergeSettings(DEFAULTS, 42).register === 'auto');
ok('默认合并：数组 saved 降级为默认', SM.mergeSettings(DEFAULTS, []).register === 'auto');

/* ---------- 图层规整 ---------- */
var l1 = SM.normalizeLayers(null);
ok('图层：null 时全部开启', SM.LAYER_KEYS.every(function (k) { return l1[k] === true; }));
var l2 = SM.normalizeLayers({ stars: false });
ok('图层：已有布尔值保持', l2.stars === false);
ok('图层：缺失键补 true', l2.labels === true && l2.milkyWay === true);
ok('图层：非布尔值视为 true', SM.normalizeLayers({ stars: 'no' }).stars === true);
ok('图层：未知键原样保留', SM.normalizeLayers({ customLayer: false }).customLayer === false);

/* ---------- 字段规整 ---------- */
ok('文本：去首尾空白', SM.normalizeText('  abc  ') === 'abc');
ok('文本：null 降级为空串', SM.normalizeText(null) === '');
ok('文本：数字转字符串', SM.normalizeText(123) === '123');

ok('温度：合法值保持', SM.clampTemperature(1.37, 0.6) === 1.4);
ok('温度：负数夹到 0', SM.clampTemperature(-1, 0.6) === 0);
ok('温度：超过 2 夹到 2', SM.clampTemperature(5, 0.6) === 2);
ok('温度：非法值用 fallback', SM.clampTemperature('abc', 0.6) === 0.6);

ok('最大输出：空值用 fallback', SM.clampMaxTokens('', 400) === 400);
ok('最大输出：低于 32 夹到 32', SM.clampMaxTokens(10, 400) === 32);
ok('最大输出：高于 4000 夹到 4000', SM.clampMaxTokens(999999, 400) === 4000);
ok('最大输出：四舍五入', SM.clampMaxTokens('127.6', 400) === 128);

/* ---------- 密钥掩码 ---------- */
ok('掩码：空值返回空串', SM.maskKey('') === '');
ok('掩码：null 返回空串', SM.maskKey(null) === '');
ok('掩码：8 位及以下露末 2 位', SM.maskKey('12345678') === '••••78');
ok('掩码：长密钥露末 4 位', SM.maskKey('sk-abcdefghijkl') === '••••••••ijkl');

/* ---------- 参数补丁规整 ---------- */
var bad = SM.normalizePatch(null);
ok('补丁：非对象返回明确错误', bad.ok === false && bad.error === 'INVALID_PATCH');
var p1 = SM.normalizePatch({ endpoint: '  https://x.test/v1  ', model: ' m1 ', key: ' k ' });
ok('补丁：端点/模型/Key 去空白',
  p1.ok && p1.value.endpoint === 'https://x.test/v1' && p1.value.model === 'm1' && p1.value.key === 'k');
ok('补丁：最大输出越界被夹取', SM.normalizePatch({ maxTokens: 999999 }).value.maxTokens === 4000);
ok('补丁：未知字段原样保留', SM.normalizePatch({ custom: 1 }).value.custom === 1);

/* ---------- 序列化往返 ---------- */
var payload = { settings: { sourceId: 'local', layers: { stars: true } }, custom: [], cfg: { vega: {} }, skills: [] };
var packed = SM.serializePayload(payload);
ok('序列化：返回 ok 与文本', packed.ok === true && typeof packed.text === 'string');
var parsed = SM.parsePayload(packed.text);
ok('序列化往返：数据一致', parsed.ok === true && JSON.stringify(parsed.value) === JSON.stringify(payload));
ok('序列化：非法载荷返回错误', SM.serializePayload(null).ok === false);
ok('解析：空串降级为空对象', SM.parsePayload('').ok === true && Object.keys(SM.parsePayload('').value).length === 0);
ok('解析：null 存储降级为空对象', SM.parsePayload(null).ok === true);
ok('解析：非法 JSON 返回明确错误', SM.parsePayload('{oops').ok === false && SM.parsePayload('{oops').error === 'PARSE_FAILED');
ok('解析：非对象 JSON 返回明确错误', SM.parsePayload('42').ok === false && SM.parsePayload('42').error === 'NOT_OBJECT');
ok('解析：JSON null 降级为空对象', SM.parsePayload('null').ok === true);

console.log('\nRESULT ' + pass + '/' + (pass + fail));
process.exitCode = fail ? 1 : 0;
