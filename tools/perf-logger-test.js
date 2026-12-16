/* ASTRUM · 渲染性能日志离线测试（任务 2）
 *
 * 覆盖：
 *  - 默认禁用时全部为空操作；
 *  - 启用后 startRender/endRender 产生 as-renderAnswer-start/end mark 与总耗时；
 *  - 章节级耗时统计、指标 HTML 与火焰图 HTML；
 *  - 无数据时降级提示。
 *
 * 用法：node tools/perf-logger-test.js
 */
'use strict';
var path = require('path');
var ROOT = path.resolve(__dirname, '..');

global.window = global;

var fillOps = 0, textOps = 0;
function fakeCtx() {
  return {
    fillRect: function () { fillOps++; },
    fillText: function () { textOps++; },
    clearRect: function () { },
    beginPath: function () { },
    moveTo: function () { },
    lineTo: function () { },
    stroke: function () { },
    fillStyle: '',
    strokeStyle: '',
    font: ''
  };
}
function fakeCanvas(w, h) {
  var ctx = fakeCtx();
  return {
    tagName: 'CANVAS', width: w || 800, height: h || 200, className: '', style: {},
    getContext: function () { return ctx; },
    get outerHTML() { return '<canvas width="' + this.width + '" height="' + this.height + '"></canvas>'; }
  };
}
global.document = {
  createElement: function (tag) { return fakeCanvas(800, 200); }
};

require(path.join(ROOT, 'core/perf-logger.js'));
var PL = global.AstroPerfLogger;
var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}

ok('AstroPerfLogger 已加载', !!PL && typeof PL.startRender === 'function');
ok('默认未启用', PL.isEnabled() === false);
ok('禁用时 mark 为空操作', PL.mark('x') === null);
ok('禁用时 measure 为空操作', PL.measure('a', 'b') === null);
ok('禁用时指标面板显示 N/A', /N\/A/.test(PL.getMetricsHTML()));
ok('禁用时火焰图显示无性能数据', /无性能数据/.test(PL.getFlameChartHTML()));

PL.enable();
ok('enable 后启用', PL.isEnabled() === true);
PL.startRender();
var h1 = PL.startSection('verdict');
ok('开始章节埋点返回句柄', !!h1 && h1.kind === 'verdict');
PL.endSection(h1);
var h2 = PL.startSection('web');
PL.endSection(h2);
var total = PL.endRender();
var data = PL.getData();
ok('记录总渲染耗时', typeof total === 'number' && total >= 0, String(total));
ok('记录 2 个章节耗时', data.sections.length === 2 && data.sections[0].kind === 'verdict' && data.sections[1].kind === 'web',
  'n=' + data.sections.length);
ok('记录 renderAnswer mark', data.marks.some(function (m) { return m.name === 'renderAnswer-start'; }) &&
  data.marks.some(function (m) { return m.name === 'renderAnswer-end'; }));
var entries = typeof performance.getEntriesByName === 'function'
  ? performance.getEntriesByName('as-renderAnswer-start') : [];
ok('Performance API 存在 as-renderAnswer-start mark', entries.length > 0, 'entries=' + entries.length);

var metrics = PL.getMetricsHTML();
ok('指标 HTML 含总耗时/章节数/平均每节', /总耗时/.test(metrics) && /章节数/.test(metrics) && /平均每节/.test(metrics), metrics);
ok('指标 HTML 章节数为 2', /<td class="v">2<\/td>/.test(metrics));
var flame = PL.getFlameChartHTML();
ok('火焰图 HTML 含 canvas 与 perf-chart', /perf-chart/.test(flame) && /canvas/.test(flame), flame);
var canvas = fakeCanvas(800, 260);
var painted = PL.paintFlameChart(canvas);
ok('火焰图绘制成功', painted === true && fillOps > 0 && textOps > 0, 'fill=' + fillOps + ' text=' + textOps);

PL.disable();
ok('disable 后恢复未启用', PL.isEnabled() === false);
var before = PL.getData().marks.length;
PL.mark('ignored');
ok('disable 后 mark 不累积', PL.getData().marks.length === before);

console.log('\nRESULT ' + pass + '/' + (pass + fail));
process.exitCode = fail ? 1 : 0;
