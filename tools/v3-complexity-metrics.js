#!/usr/bin/env node
/**
 * ASTRUM V3 复杂度与文件规模度量（确定性输出）
 *
 * 重要：本脚本不是 Archify，计数口径与历史 Archify 数据不可直接对比。
 * 计数规则：
 *   - 复杂度 = 1 + 决策点个数；
 *   - 决策点按正则匹配 if / for / while / case / catch / && / || / ? 计数；
 *   - 可选链 ?. 不计入（先归一为 .）；
 *   - 只统计以「两个空格 + function 名称(」开头的具名函数；
 *   - 函数边界按花括号配对确定，不做语义分析。
 *
 * 用法：
 *   node tools/v3-complexity-metrics.js
 *   node tools/v3-complexity-metrics.js --json
 *   node tools/v3-complexity-metrics.js --base=f6f189c
 *
 * 输出：固定顺序的纯文本或 JSON，可直接写入报告；不访问网络、不写文件。
 */
'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const asJson = args.indexOf('--json') >= 0;
let BASE = 'f6f189c';
args.forEach(function (a) {
  var m = a.match(/^--base=(.+)$/);
  if (m) BASE = m[1];
});

function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8'); }
function linesOf(text) { return text.split(/\r?\n/); }

function complexity(src) {
  const s = src.replace(/\?\./g, '.');
  const m = s.match(/\b(if|for|while|case|catch)\b|&&|\|\||\?/g);
  return 1 + (m ? m.length : 0);
}

function extractFn(lines, startIdx) {
  let depth = 0;
  for (let j = startIdx; j < lines.length; j++) {
    for (const ch of lines[j]) { if (ch === '{') depth++; else if (ch === '}') depth--; }
    if (depth === 0 && j > startIdx) return lines.slice(startIdx, j + 1).join('\n');
  }
  return '';
}

function functionsIn(text, rendererOnly) {
  const lines = linesOf(text);
  const out = [];
  lines.forEach(function (l, i) {
    const re = rendererOnly ? /^  function (render\w+)\(s, c\) \{/ : /^  function (\w+)\(/;
    const m = l.match(re);
    if (m) out.push({ name: m[1], complexity: complexity(extractFn(lines, i)) });
    if (rendererOnly) {
      const a = l.match(/^  register\('([^']+)', function \(s, c\) \{/);
      if (a) out.push({ name: 'anonymous:' + a[1], complexity: complexity(extractFn(lines, i)) });
    }
  });
  return out;
}

function stats(list) {
  const total = list.reduce(function (a, x) { return a + x.complexity; }, 0);
  const max = list.reduce(function (a, x) { return Math.max(a, x.complexity); }, 0);
  return { count: list.length, total: total, max: max, over25: list.filter(function (x) { return x.complexity >= 25; }).length };
}

function fnByName(text, name) {
  const lines = linesOf(text);
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].indexOf('function ' + name + '(') >= 0) return complexity(extractFn(lines, i));
  }
  return null;
}

const FAMILY_FILES = [
  'core/answer-sections-local.js',
  'core/answer-sections-research.js',
  'core/answer-sections-interactive.js'
];

let before = null;
try {
  const baseSrc = execFileSync('git', ['show', BASE + ':core/answer-sections.js'], { cwd: ROOT, encoding: 'utf8' });
  const oldR = functionsIn(baseSrc, true);
  const baseApp = execFileSync('git', ['show', BASE + ':core/app.js'], { cwd: ROOT, encoding: 'utf8' });
  before = {
    ref: BASE,
    fileLines: linesOf(baseSrc).length,
    renderers: stats(oldR),
    renderAnswer: fnByName(baseApp, 'renderAnswer'),
    renderSettings: fnByName(baseApp, 'renderSettings')
  };
} catch (e) {
  before = { ref: BASE, unavailable: true };
}

let allRenderers = [];
FAMILY_FILES.forEach(function (f) { allRenderers = allRenderers.concat(functionsIn(read(f), true)); });
const familyStats = FAMILY_FILES.map(function (f) {
  return { file: f, lines: linesOf(read(f)).length };
});
let allNamed = [];
FAMILY_FILES.forEach(function (f) { allNamed = allNamed.concat(functionsIn(read(f), false)); });
const moduleLines = {
  'core/answer-sections.js': linesOf(read('core/answer-sections.js')).length,
  'core/answer-plan.js': linesOf(read('core/answer-plan.js')).length,
  'core/sources.js': linesOf(read('core/sources.js')).length,
  'core/sources-prompt.js': linesOf(read('core/sources-prompt.js')).length,
  'core/sources-device.js': linesOf(read('core/sources-device.js')).length,
  'core/sources-search.js': linesOf(read('core/sources-search.js')).length,
  'core/model-protocol.js': linesOf(read('core/model-protocol.js')).length,
  'core/settings-model.js': linesOf(read('core/settings-model.js')).length,
  'core/settings-renderers.js': linesOf(read('core/settings-renderers.js')).length
};

const report = {
  tool: 'v3-complexity-metrics',
  note: '非 Archify 口径，不能与历史 Archify 数据直接对比',
  rule: 'complexity = 1 + if/for/while/case/catch/&&/||/?',
  before: before,
  after: {
    renderers: stats(allRenderers),
    families: familyStats,
    allFunctionsOver25: allNamed.filter(function (x) { return x.complexity >= 25; }),
    modules: moduleLines,
    renderAnswer: fnByName(read('core/app.js'), 'renderAnswer'),
    renderSettings: fnByName(read('core/app.js'), 'renderSettings'),
    settingsFunctions: functionsIn(read('core/settings-renderers.js'), false).map(function (x) {
      return { name: x.name, complexity: x.complexity };
    }),
    modelFunctions: functionsIn(read('core/settings-model.js'), false).map(function (x) {
      return { name: x.name, complexity: x.complexity };
    })
  }
};

if (asJson) {
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
} else {
  console.log('ASTRUM V3 complexity metrics (non-Archify)');
  console.log('rule: ' + report.rule);
  if (before.unavailable) console.log('before: baseline ' + BASE + ' unavailable');
  else {
    console.log('before: fileLines=' + before.fileLines +
      ' renderers=' + before.renderers.count +
      ' total=' + before.renderers.total +
      ' max=' + before.renderers.max);
    console.log('before: renderAnswer=' + before.renderAnswer);
    console.log('before: renderSettings=' + before.renderSettings);
  }
  console.log('after: renderers=' + report.after.renderers.count +
    ' total=' + report.after.renderers.total +
    ' max=' + report.after.renderers.max +
    ' over25=' + report.after.renderers.over25);
  console.log('after: renderAnswer=' + report.after.renderAnswer);
  console.log('after: renderSettings=' + report.after.renderSettings);
  familyStats.forEach(function (x) { console.log('file: ' + x.file + '=' + x.lines); });
  Object.keys(moduleLines).forEach(function (k) { console.log('file: ' + k + '=' + moduleLines[k]); });
  report.after.settingsFunctions.forEach(function (x) { console.log('settings: ' + x.name + '=' + x.complexity); });
  report.after.modelFunctions.forEach(function (x) { console.log('model: ' + x.name + '=' + x.complexity); });
  console.log('after: namedFunctionsOver25=' + report.after.allFunctionsOver25.length);
}
