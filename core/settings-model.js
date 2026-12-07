/* ASTRUM · 设置数据层（纯函数）
 *
 * 从 core/app.js 的设置渲染中抽出的非界面逻辑：
 *   默认值合并、来源字段规整、数值边界、持久化载荷序列化/解析、密钥掩码。
 *
 * 约定：本模块不创建 DOM、不发请求、不读写 localStorage。
 * 存储读写仍留在 app 层，这里只接收/返回值。
 * 非法输入返回明确错误码或约定的降级值，不静默吞掉。
 */
(function (root) {
  'use strict';

  /* localStorage 键名是数据契约的一部分，集中在这里便于审计与测试。 */
  var KEYS = {
    settingsBase: 'astrum.v2',
    theme: 'astrum.theme'
  };

  /* 星图图层的固定键；未知键保留，避免未来新增图层被旧版本合并时丢掉。 */
  var LAYER_KEYS = [
    'stars', 'milkyWay', 'constellations', 'deepSkyObjects',
    'planets', 'horizon', 'labels'
  ];

  function isPlainObject(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  }

  /* 默认值合并：
   *  - saved 非对象时降级为 defaults 的拷贝；
   *  - 已移除的伪来源 local-pro / local-pop 回落到 local（与旧版本一致）；
   *  - 不在这里展开 layers，保持持久化载荷的原样形状。 */
  function mergeSettings(defaults, saved) {
    var out = Object.assign({}, isPlainObject(defaults) ? defaults : {});
    if (isPlainObject(saved)) {
      Object.keys(saved).forEach(function (k) { out[k] = saved[k]; });
    }
    if (out.sourceId === 'local-pro' || out.sourceId === 'local-pop') out.sourceId = 'local';
    return out;
  }

  /* 图层开关：缺失或非布尔值一律视为开启；已有布尔值保持；
   * 未知键原样保留。传入 null 时返回全开。 */
  function normalizeLayers(layers) {
    var out = {};
    if (isPlainObject(layers)) {
      Object.keys(layers).forEach(function (k) { out[k] = layers[k]; });
    }
    LAYER_KEYS.forEach(function (k) {
      if (typeof out[k] !== 'boolean') out[k] = true;
    });
    return out;
  }

  /* 端点 / 模型 / Key 的输入规整：统一转字符串并去掉首尾空白。 */
  function normalizeText(v) {
    return String(v == null ? '' : v).trim();
  }

  /* 温度：非法值降级为 fallback，其余夹取到 [0, 2]，保留一位小数。 */
  function clampTemperature(v, fallback) {
    var f = (typeof fallback === 'number' && isFinite(fallback)) ? fallback : 0.6;
    var n = Number(v);
    if (!isFinite(n)) return f;
    if (n < 0) n = 0;
    if (n > 2) n = 2;
    return Math.round(n * 10) / 10;
  }

  /* 最大输出 token：空值降级为 fallback，其余四舍五入并夹取到 [32, 4000]。
   * fallback 只在 Number(v) 为 0 / NaN 时生效（与旧输入处理一致）。 */
  function clampMaxTokens(v, fallback) {
    var f = (typeof fallback === 'number' && isFinite(fallback)) ? fallback : 400;
    var raw = Number(v) || f;
    var n = Math.round(raw);
    if (n < 32) n = 32;
    if (n > 4000) n = 4000;
    return n;
  }

  /* 密钥掩码：与 Sources.maskKey 的显示规则逐字一致。
   * 8 位及以下只露末 2 位，更长露末 4 位；空值返回空串。 */
  function maskKey(rawKey) {
    var k = String(rawKey == null ? '' : rawKey);
    if (!k) return '';
    return k.length <= 8 ? '••••' + k.slice(-2) : '••••••••' + k.slice(-4);
  }

  /* 供应商参数补丁的规整：只处理已知字段，未知字段原样带回。
   * 返回 { ok, value, error }，调用方据此决定是否写入。 */
  function normalizePatch(patch) {
    if (!isPlainObject(patch)) return { ok: false, value: {}, error: 'INVALID_PATCH' };
    var out = {};
    Object.keys(patch).forEach(function (k) { out[k] = patch[k]; });
    if (Object.prototype.hasOwnProperty.call(out, 'endpoint')) out.endpoint = normalizeText(out.endpoint);
    if (Object.prototype.hasOwnProperty.call(out, 'model')) out.model = normalizeText(out.model);
    if (Object.prototype.hasOwnProperty.call(out, 'key')) out.key = normalizeText(out.key);
    if (Object.prototype.hasOwnProperty.call(out, 'temperature')) out.temperature = clampTemperature(out.temperature, 0.6);
    if (Object.prototype.hasOwnProperty.call(out, 'maxTokens')) out.maxTokens = clampMaxTokens(out.maxTokens, 400);
    return { ok: true, value: out, error: null };
  }

  /* 持久化载荷序列化：返回 { ok, text } 或 { ok:false, error }。 */
  function serializePayload(payload) {
    if (!isPlainObject(payload)) return { ok: false, text: '', error: 'INVALID_PAYLOAD' };
    try {
      var text = JSON.stringify(payload);
      if (typeof text !== 'string') return { ok: false, text: '', error: 'NOT_SERIALIZABLE' };
      return { ok: true, text: text, error: null };
    } catch (e) {
      return { ok: false, text: '', error: 'SERIALIZE_FAILED' };
    }
  }

  /* 持久化载荷解析：空值降级为 {}；JSON 非法或非对象返回明确错误。
   * 与旧行为一致：null / 空串不抛错，直接当作空存储。 */
  function parsePayload(text) {
    if (text == null || text === '') return { ok: true, value: {}, error: null };
    var parsed;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      return { ok: false, value: {}, error: 'PARSE_FAILED' };
    }
    if (parsed == null) return { ok: true, value: {}, error: null };
    if (!isPlainObject(parsed)) return { ok: false, value: {}, error: 'NOT_OBJECT' };
    return { ok: true, value: parsed, error: null };
  }

  root.AstroSettingsModel = {
    KEYS: KEYS,
    LAYER_KEYS: LAYER_KEYS,
    isPlainObject: isPlainObject,
    mergeSettings: mergeSettings,
    normalizeLayers: normalizeLayers,
    normalizeText: normalizeText,
    clampTemperature: clampTemperature,
    clampMaxTokens: clampMaxTokens,
    maskKey: maskKey,
    normalizePatch: normalizePatch,
    serializePayload: serializePayload,
    parsePayload: parsePayload
  };
})(typeof window !== 'undefined' ? window : globalThis);
