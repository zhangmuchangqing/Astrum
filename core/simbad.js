/* ASTRUM · SIMBAD 查询客户端
 *
 * 定位：**用户显式触发**的权威数据查询，不参与现有答案的推理。
 *
 * 为什么不接进 compose：
 *   现有每条证据都带固定的核验日期（verified）。SIMBAD 返回的是「此刻的值」，
 *   混进同一条证据链会让「可复算」这个承诺变得含糊——
 *   用户看到的数字，到底是可以复核的常数，还是刚才那一刻的快照？
 *   所以它单独成块，标注 realtime，与本地证据并列而不是混入。
 *
 * 隐私：只发送天体名称（如 M42），不发送位置、对话内容或任何本地数据。
 *
 * 实现：走 SIMBAD TAP（ADQL + JSON），比解析 ASCII 输出稳健得多。
 */
(function (root) {
  'use strict';

  var TAP = 'https://simbad.u-strasbg.fr/simbad/sim-tap/sync';
  var TIMEOUT = 8000;
  var CACHE_KEY = 'astrum.simbad.cache.v1';
  var CACHE_TTL = 24 * 3600 * 1000;
  var MAX_CACHE = 60;

  function readCache() {
    try { return JSON.parse(root.localStorage.getItem(CACHE_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function writeCache(c) {
    try {
      var keys = Object.keys(c);
      if (keys.length > MAX_CACHE) {
        keys.sort(function (a, b) { return (c[a].at || 0) - (c[b].at || 0); });
        keys.slice(0, keys.length - MAX_CACHE).forEach(function (k) { delete c[k]; });
      }
      root.localStorage.setItem(CACHE_KEY, JSON.stringify(c));
    } catch (e) {}
  }

  /* 名称规范化：去掉多余空格与中文标点，SIMBAD 对 'M 42' / 'M42' 都能识别，统一成后者 */
  function norm(name) {
    return String(name || '').trim().replace(/\s+/g, ' ').replace(/\s*(\d+)\s*$/, '$1');
  }

  function buildAdql(ident) {
    var safe = norm(ident).replace(/'/g, "''");
    /* 只取 basic 表里确实存在的列。实测 V 不在 basic 中（返回 400 unresolved identifier），
     * 取星等需要再 join allfluxes，为减少失败面先不做。 */
    return "SELECT TOP 1 main_id, ra, dec, otype, plx_value FROM basic " +
      "JOIN ident ON ident.oidref = basic.oid " +
      "WHERE ident.id = '" + safe + "'";
  }

  /* 解析 TAP 的 {metadata, data} 结构。单独导出便于离线测试。 */
  function parse(payload) {
    if (!payload || !Array.isArray(payload.metadata) || !Array.isArray(payload.data)) return null;
    if (!payload.data.length) return null;
    var cols = payload.metadata.map(function (m) { return m.name; });
    var row = payload.data[0];
    var o = {};
    cols.forEach(function (c, i) { o[c] = row[i]; });
    if (!o.main_id) return null;
    return {
      id: String(o.main_id).trim(),
      ra: num(o.ra),
      dec: num(o.dec),
      otype: o.otype || '',
      plx: num(o.plx_value),
      vmag: num(o.V)
    };
  }

  function num(v) {
    if (v == null || v === '') return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }

  /* 距离：优先用视差（mas）换算，秒差距 = 1000 / 视差 */
  function distanceLy(info) {
    if (!info || !info.plx || info.plx <= 0) return null;
    var pc = 1000 / info.plx;
    return Math.round(pc * 3.26156);
  }

  function cached(ident) {
    var c = readCache()[norm(ident).toLowerCase()];
    if (!c) return null;
    if (Date.now() - (c.at || 0) > CACHE_TTL) return null;
    return c.info || null;
  }

  var HOSTS = [
    'https://simbad.harvard.edu/simbad/sim-tap/sync',
    TAP,
    'https://simbad.cds.unistra.fr/simbad/sim-tap/sync'
  ];

  function tapUrl(base, ident) {
    return base + '?request=doQuery&lang=adql&format=json&query=' +
      encodeURIComponent(buildAdql(ident));
  }

  /* P0-01：SIMBAD 错误分类。必须区分网络、TLS、HTTP、超时、解析与无结果，
   * 不能把网络错误解释成「SIMBAD 没有该天体」。 */
  function classifyFailure(e, httpStatus) {
    var msg = String((e && e.message) || e || '');
    if (httpStatus) return { code: 'HTTP_ERROR', message: 'HTTP ' + httpStatus, status: httpStatus };
    if (e && e.name === 'AbortError') return { code: 'TIMEOUT', message: '请求超时' };
    if (/certificate|SSL|TLS|CERT_/i.test(msg)) return { code: 'TLS_ERROR', message: msg };
    if (/JSON|Unexpected token|parse/i.test(msg)) return { code: 'INVALID_RESPONSE', message: msg };
    return { code: 'NETWORK_ERROR', message: msg || '网络不可达' };
  }

  async function lookup(ident, opts) {
    opts = opts || {};
    var key = norm(ident).toLowerCase();
    if (!key) return { ok: false, reason: 'empty', code: 'INVALID_RESPONSE', attempts: [] };

    var hit = cached(ident);
    if (hit) return { ok: true, info: hit, from: 'cache', code: 'SUCCESS', attempts: [] };

    var extSignal = opts.signal || null;
    var cancelled = false;
    var attempts = [];
    var last = { code: 'NETWORK_ERROR', message: '网络不可达' };
    for (var i = 0; i < HOSTS.length; i++) {
      if (cancelled || (extSignal && extSignal.aborted)) {
        return { ok: false, reason: 'cancelled', code: 'TIMEOUT', attempts: attempts };
      }
      var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, TIMEOUT);
      var onExtAbort = function () { cancelled = true; if (ctrl) ctrl.abort(); };
      if (extSignal && extSignal.addEventListener) extSignal.addEventListener('abort', onExtAbort);
      var httpStatus = 0;
      try {
        var r = await fetch(tapUrl(HOSTS[i], ident), { signal: ctrl ? ctrl.signal : undefined });
        httpStatus = r.status;
        if (!r.ok) throw new Error('HTTP ' + r.status);
        var payload = await r.json();
        var info = parse(payload);
        if (!info) {
          attempts.push({ host: HOSTS[i], code: 'NO_RESULTS', message: '查询成功但没有匹配天体' });
          return { ok: false, reason: 'not-found', code: 'NO_RESULTS', attempts: attempts };
        }
        var c = readCache();
        c[key] = { at: Date.now(), info: info };
        writeCache(c);
        attempts.push({ host: HOSTS[i], code: 'SUCCESS', message: '返回有效天体数据' });
        return { ok: true, info: info, from: 'network', host: HOSTS[i], code: 'SUCCESS', attempts: attempts };
      } catch (e) {
        if (cancelled) {
          attempts.push({ host: HOSTS[i], code: 'TIMEOUT', message: '已取消' });
          return { ok: false, reason: 'cancelled', code: 'TIMEOUT', attempts: attempts };
        }
        last = classifyFailure(e, httpStatus || 0);
        attempts.push({ host: HOSTS[i], code: last.code, message: last.message, status: last.status || null });
      } finally {
        clearTimeout(timer);
        if (extSignal && extSignal.removeEventListener) extSignal.removeEventListener('abort', onExtAbort);
      }
    }
    return { ok: false, reason: last.message, code: last.code, attempts: attempts };
  }

  function clearCache() {
    try { root.localStorage.removeItem(CACHE_KEY); } catch (e) {}
  }

  root.Simbad = {
    lookup: lookup, parse: parse, norm: norm,
    classifyFailure: classifyFailure,
    distanceLy: distanceLy, buildAdql: buildAdql,
    HOSTS: HOSTS,
    clearCache: clearCache, TIMEOUT: TIMEOUT
  };
})(typeof window !== 'undefined' ? window : globalThis);
