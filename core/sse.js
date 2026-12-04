/* ASTRUM · SSE / 流式解析（无网络、无状态）
 *
 * 从 core/sources.js 分离出的职责：按行切分 SSE、跨 chunk 解码 UTF-8、
 * 派发 data 事件、识别 [DONE]、记录解析错误与流内错误。
 *
 * 协议差异（增量文本、usage 累积）由依赖注入：
 *   read(res, shape, acc, onDelta, { streamDelta, mergeUsage })
 * 缺省时回退到 AstroModelProtocol，便于浏览器与测试共用同一实现。
 *
 * 约束：不重试、不切换来源、不伪造完成状态；异常交回调用方分类。
 */
(function (root) {
  'use strict';

  function read(res, shape, acc, onDelta, deps) {
    deps = deps || {};
    var streamDelta = deps.streamDelta ||
      (root.AstroModelProtocol && root.AstroModelProtocol.streamDelta);
    var mergeUsage = deps.mergeUsage ||
      (root.AstroModelProtocol && root.AstroModelProtocol.mergeUsage);
    if (typeof streamDelta !== 'function' || typeof mergeUsage !== 'function') {
      return Promise.reject(new Error('AstroSSE 缺少 streamDelta/mergeUsage 依赖'));
    }

    return new Promise(function (resolve, reject) {
      var reader = res.body.getReader();
      var dec = new TextDecoder('utf-8');
      var buffer = '';
      var dataLines = [];
      var done = false;
      var finished = false;

      function emit(data) {
        if (finished || done) return;
        data = String(data || '').trim();
        if (!data) return;
        if (data === '[DONE]') { done = true; return; }
        var obj;
        try { obj = JSON.parse(data); } catch (e) { acc.parseErrors++; return; }
        if (obj && obj.error) { acc.streamError = obj.error; return; }
        var delta = streamDelta(shape, obj);
        if (delta) onDelta(delta);
        mergeUsage(acc, shape, obj);
      }
      function flushEvent() {
        if (!dataLines.length) return;
        var data = dataLines.join('\n');
        dataLines = [];
        emit(data);
      }
      function handleLine(line) {
        if (done) return;
        if (!line) { flushEvent(); return; }
        if (line.charAt(0) === ':') return;
        var idx = line.indexOf(':');
        var field = idx < 0 ? line : line.slice(0, idx);
        var value = idx < 0 ? '' : line.slice(idx + 1);
        if (value.charAt(0) === ' ') value = value.slice(1);
        if (field === 'data') {
          if (dataLines.length) {
            var prev = dataLines.join('\n').trim();
            if (prev === '[DONE]') { done = true; dataLines = []; }
            else {
              try { JSON.parse(prev); flushEvent(); } catch (e) { /* 多行 data 继续累积 */ }
            }
          }
          if (!done) dataLines.push(value);
        }
      }
      function drain() {
        var m;
        while ((m = buffer.match(/\r?\n/))) {
          var line = buffer.slice(0, m.index);
          buffer = buffer.slice(m.index + m[0].length);
          handleLine(line);
          if (done) break;
        }
      }
      function finish() {
        if (finished) return;
        finished = true;
        resolve();
      }
      function pump() {
        if (done) { finish(); return; }
        return reader.read().then(function (r) {
          if (r.done) {
            buffer += dec.decode();
            if (buffer) { handleLine(buffer); buffer = ''; }
            flushEvent();
            finish();
            return;
          }
          buffer += dec.decode(r.value, { stream: true });
          drain();
          return pump();
        }).catch(function (e) {
          if (finished) return;
          finished = true;
          try { reader.cancel(); } catch (x) { /* 忽略 */ }
          reject(e);
        });
      }
      pump();
    });
  }

  root.AstroSSE = { read: read };
})(typeof window !== 'undefined' ? window : globalThis);
