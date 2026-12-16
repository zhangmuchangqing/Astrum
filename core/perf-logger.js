/* ASTRUM · 性能日志（仅 ?debug=1 模式启用）
 * 用途：用 Performance API 记录 renderAnswer / 各章节渲染耗时，生成火焰图与指标面板。
 * 未启用时 mark/measure 均为空操作，不影响正常用户。 */
(function (root) {
  'use strict';

  var perf = (root && root.performance && typeof root.performance.now === 'function')
    ? root.performance
    : (typeof performance !== 'undefined' && performance && typeof performance.now === 'function' ? performance : null);
  var enabled = false;
  var marks = [];
  var measures = [];
  var sectionMeasures = [];
  var seq = 0;

  function now() {
    return perf && typeof perf.now === 'function' ? perf.now() : Date.now();
  }

  function enable() { enabled = true; return enabled; }
  function disable() { enabled = false; return enabled; }
  function isEnabled() { return enabled; }

  function reset() {
    marks.length = 0;
    measures.length = 0;
    sectionMeasures.length = 0;
    seq = 0;
  }

  function mark(name) {
    if (!enabled) return null;
    var n = String(name == null ? '' : name);
    var at = now();
    if (perf && typeof perf.mark === 'function') {
      try { perf.mark('as-' + n); } catch (e) { /* 旧浏览器不支持时忽略 */ }
    }
    marks.push({ name: n, at: at });
    return at;
  }

  function measure(from, to) {
    if (!enabled) return null;
    var a = String(from == null ? '' : from);
    var b = String(to == null ? '' : to);
    var record = null;
    if (perf && typeof perf.measure === 'function') {
      try {
        var m = perf.measure('as-' + a + '-' + b, 'as-' + a, 'as-' + b);
        if (m && typeof m.duration === 'number') record = { from: a, to: b, dur: m.duration, at: now() };
      } catch (e) { /* 缺少 mark 时回退到手动差值 */ }
    }
    if (!record) {
      var startAt = null, endAt = null;
      marks.forEach(function (x) {
        if (x.name === a) startAt = x.at;
        if (x.name === b) endAt = x.at;
      });
      if (startAt == null || endAt == null) return null;
      record = { from: a, to: b, dur: Math.max(0, endAt - startAt), at: endAt };
    }
    measures.push(record);
    return record.dur;
  }

  /* 渲染入口埋点（供 renderAnswer 调用） */
  function startRender() {
    if (!enabled) return;
    reset();
    mark('renderAnswer-start');
  }

  function endRender() {
    if (!enabled) return null;
    mark('renderAnswer-end');
    return measure('renderAnswer-start', 'renderAnswer-end');
  }

  /* 章节级埋点（供 sectionNode 调用），与总渲染耗时分开统计 */
  function startSection(kind) {
    if (!enabled) return null;
    seq += 1;
    var tag = 'section-' + seq;
    mark(tag + '-start');
    return { tag: tag, kind: String(kind || 'unknown'), at: now() };
  }

  function endSection(handle) {
    if (!enabled || !handle) return null;
    mark(handle.tag + '-end');
    var dur = Math.max(0, now() - handle.at);
    sectionMeasures.push({ kind: handle.kind, dur: dur, at: now() });
    return dur;
  }

  function getData() {
    return {
      enabled: enabled,
      marks: marks.slice(),
      measures: measures.slice(),
      sections: sectionMeasures.slice()
    };
  }

  function getFlameChartHTML() {
    var bars = sectionMeasures.length ? sectionMeasures : measures;
    if (!bars.length) {
      return '<div class="perf-chart"><div class="perf-empty">无性能数据</div></div>';
    }
    return '<div class="perf-chart"><canvas class="perf-canvas" width="800" height="' +
      Math.max(120, bars.length * 22 + 24) + '"></canvas></div>';
  }

  function paintFlameChart(canvas) {
    if (!canvas || !canvas.getContext) return false;
    var bars = sectionMeasures.length ? sectionMeasures : measures;
    if (!bars.length) return false;
    var ctx;
    try { ctx = canvas.getContext('2d'); } catch (e) { return false; }
    if (!ctx || typeof ctx.fillRect !== 'function') return false;
    var width = canvas.width || 800;
    var height = canvas.height || 200;
    var maxDur = 0;
    bars.forEach(function (m) { if (m.dur > maxDur) maxDur = m.dur; });
    if (maxDur <= 0) maxDur = 1;

    try {
      if (typeof ctx.clearRect === 'function') ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#f8f8f8';
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = '#ddd';
      if (typeof ctx.beginPath === 'function') {
        ctx.beginPath();
        for (var i = 0; i <= 5; i++) {
          var gx = (i / 5) * width;
          if (typeof ctx.moveTo === 'function') ctx.moveTo(gx, 0);
          if (typeof ctx.lineTo === 'function') ctx.lineTo(gx, height);
        }
        if (typeof ctx.stroke === 'function') ctx.stroke();
      }
      var barH = 16, gap = 4;
      bars.forEach(function (m, idx) {
        var w = Math.max(1, (m.dur / maxDur) * (width - 140));
        var y = idx * (barH + gap) + 10;
        ctx.fillStyle = m.kind ? '#4caf50' : '#2196f3';
        ctx.fillRect(0, y, w, barH);
        ctx.fillStyle = '#333';
        if (typeof ctx.fillText === 'function') {
          if (typeof ctx.font === 'string') ctx.font = '12px sans-serif';
          var label = m.kind || m.to || (m.from + '-' + m.to);
          ctx.fillText(String(label), 5, y + barH - 4);
          ctx.fillText(Number(m.dur || 0).toFixed(1) + 'ms', Math.min(width - 50, w + 5), y + barH - 4);
        }
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  function getMetricsHTML() {
    var last = measures.length ? measures[measures.length - 1] : null;
    var total = last ? last.dur : null;
    var list = sectionMeasures.length ? sectionMeasures : measures;
    var count = list.length;
    var sum = 0;
    list.forEach(function (m) { sum += m.dur || 0; });
    var avg = count ? sum / count : null;
    return '<div class="perf-metrics"><table class="kv">' +
      '<tr><th>总耗时</th><td class="v">' + (total == null ? 'N/A' : total.toFixed(1)) + ' ms</td></tr>' +
      '<tr><th>章节数</th><td class="v">' + count + '</td></tr>' +
      '<tr><th>平均每节</th><td class="v">' + (avg == null ? 'N/A' : avg.toFixed(1)) + ' ms</td></tr>' +
      '</table></div>';
  }

  root.AstroPerfLogger = {
    enable: enable,
    disable: disable,
    isEnabled: isEnabled,
    reset: reset,
    mark: mark,
    measure: measure,
    startRender: startRender,
    endRender: endRender,
    startSection: startSection,
    endSection: endSection,
    getData: getData,
    getFlameChartHTML: getFlameChartHTML,
    paintFlameChart: paintFlameChart,
    getMetricsHTML: getMetricsHTML
  };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
