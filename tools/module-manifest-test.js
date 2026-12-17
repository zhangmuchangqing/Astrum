/* ASTRUM · 模块清单与加载顺序一致性测试（AR-02）
 *
 * 检查 tools 之外的唯一权威 core/module-manifest.js 与以下位置一致：
 *  - index.html 的 <script src> 顺序与文件存在性；
 *  - 启动守卫读取清单、fallback 列表覆盖全部必需全局；
 *  - csptest 探针加载的脚本顺序与 index 一致；
 *  - build-standalone 使用 index 顺序内联，产物（如存在）保留顺序。
 *
 * 用法：node tools/module-manifest-test.js
 */
'use strict';
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');

var ROOT = path.resolve(__dirname, '..');
var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + name + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + name + (extra ? ' | ' + extra : '')); }
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

global.window = global;
require(path.join(ROOT, 'core/module-manifest.js'));
var M = global.ASTRUM_MODULE_MANIFEST;
ok('模块清单已定义', !!M && Array.isArray(M.required) && M.required.length > 0);
var required = (M && M.required) || [];
ok('必需模块字段齐全（script/global/deps/fallback）', required.every(function (m) {
  return m && typeof m.script === 'string' && m.script &&
    typeof m.global === 'string' && m.global &&
    Array.isArray(m.deps) && typeof m.fallback === 'string' && m.fallback;
}));
ok('可选模块字段齐全', (M.optional || []).every(function (m) {
  return m && typeof m.script === 'string' && m.script &&
    typeof m.global === 'string' && m.global && typeof m.fallback === 'string' && m.fallback;
}));
ok('清单中脚本均存在', required.concat(M.optional || []).every(function (m) {
  return fs.existsSync(path.join(ROOT, m.script));
}), required.concat(M.optional || []).filter(function (m) { return !fs.existsSync(path.join(ROOT, m.script)); }).map(function (m) { return m.script; }).join(','));

var index = read('index.html');
var indexScripts = [];
var re = /<script[^>]*\ssrc="([^"]+)"[^>]*><\/script>/g;
var m;
while ((m = re.exec(index)) !== null) indexScripts.push(m[1]);

var missingInIndex = required.filter(function (x) { return indexScripts.indexOf(x.script) < 0; });
ok('所有必需模块已按清单出现在 index.html', missingInIndex.length === 0,
  missingInIndex.map(function (x) { return x.script; }).join(',') || 'all');

var idxPos = required.map(function (x) { return indexScripts.indexOf(x.script); });
var ordered = idxPos.every(function (p, i) { return p >= 0 && (i === 0 || p > idxPos[i - 1]); });
ok('必需模块在 index.html 中的顺序与清单一致', ordered, idxPos.join(','));

/* 依赖必须先于依赖者加载 */
var depBad = [];
required.forEach(function (x) {
  (x.deps || []).forEach(function (dep) {
    var d = required.filter(function (y) { return y.global === dep; })[0];
    if (!d) { depBad.push(x.global + '->' + dep + '(未登记)'); return; }
    if (indexScripts.indexOf(d.script) > indexScripts.indexOf(x.script)) depBad.push(x.global + '->' + dep);
  });
});
ok('模块依赖顺序满足（被依赖者先加载）', depBad.length === 0, depBad.join(','));

/* 启动守卫：读取清单 + fallback 覆盖全部必需全局 */
var guardMatch = index.match(/<script>[\s\S]*?var FALLBACK = \[([\s\S]*?)\];/);
ok('启动守卫内联脚本可定位', !!guardMatch);
var fallbackGlobals = [];
if (guardMatch) {
  var fre = /'([A-Za-z0-9_]+)'/g;
  var fm;
  while ((fm = fre.exec(guardMatch[1])) !== null) fallbackGlobals.push(fm[1]);
}
var reqGlobals = required.map(function (x) { return x.global; });
var missingFallback = reqGlobals.filter(function (g) { return fallbackGlobals.indexOf(g) < 0; });
ok('启动守卫 fallback 覆盖全部必需全局', missingFallback.length === 0, missingFallback.join(',') || 'all');
ok('启动守卫优先读取模块清单并输出脚本路径', /ASTRUM_MODULE_MANIFEST/.test(index) &&
  /m\.script/.test(index) && /缺失的模块/.test(index));

/* 脚本缺失运行时提示：在 vm 中执行真实内联守卫，确认能报告 全局名 (脚本路径) */
var vm = require('vm');
var guardBlock = '';
var gbRe = /<script>([\s\S]*?)<\/script>/g;
var gbM;
while ((gbM = gbRe.exec(index)) !== null) {
  var code = gbM[1];
  if (code.indexOf('DOMContentLoaded') >= 0 && code.indexOf('var FALLBACK') >= 0) { guardBlock = code; break; }
}
ok('守卫内联脚本已提取', !!guardBlock);
if (guardBlock) {
  function runGuard(winProps, manifest) {
    var callbacks = [];
    var inserted = [];
    var fakeWin = Object.assign({}, winProps, {
      ASTRUM_MODULE_MANIFEST: manifest,
      addEventListener: function (name, cb) { if (name === 'DOMContentLoaded') callbacks.push(cb); }
    });
    var doc = {
      createElement: function () {
        return {
          attrs: {}, innerHTML: '',
          setAttribute: function (k, v) { this.attrs[k] = v; },
          appendChild: function () { }, querySelector: function () { return null; },
          style: {}
        };
      },
      body: { firstChild: null, insertBefore: function (node) { inserted.push(node); }, appendChild: function (node) { inserted.push(node); } },
      documentElement: { appendChild: function (node) { inserted.push(node); }, style: {} },
      getElementById: function () { return null; }
    };
    vm.runInNewContext(guardBlock, { window: fakeWin, document: doc, Array: Array, Object: Object });
    callbacks.forEach(function (cb) { cb(); });
    return { inserted: inserted, text: inserted.map(function (n) { return String(n.innerHTML || ''); }).join('\n') };
  }
  var resMissing = runGuard({ Astro: {} }, { required: [
    { global: 'Astro', script: 'core/astro.js' },
    { global: 'MissingMod', script: 'core/missing.js' }
  ] });
  ok('守卫缺失时阻断并报告具体模块与脚本路径', resMissing.inserted.length === 1 &&
    resMissing.text.indexOf('MissingMod (core/missing.js)') >= 0 &&
    resMissing.text.indexOf('Astro (core/astro.js)') < 0,
    resMissing.text.match(/缺失的模块：[^<]*<code>[^<]*<\/code>/g) ? 'reported' : resMissing.text.slice(0, 80));
  var resPresent = runGuard({ Astro: {}, MissingMod: {} }, { required: [
    { global: 'Astro', script: 'core/astro.js' },
    { global: 'MissingMod', script: 'core/missing.js' }
  ] });
  ok('守卫在模块齐全时不插入阻断层', resPresent.inserted.length === 0);
}

/* CSP 哈希与内联脚本一致（防止修改守卫后忘记 sync） */
var cspMatch = index.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)" \/>/);
ok('CSP meta 存在', !!cspMatch);
var hashes = [];
if (cspMatch) {
  var hre = /'sha256-([A-Za-z0-9+/=]+)'/g;
  var hm;
  while ((hm = hre.exec(cspMatch[1])) !== null) hashes.push(hm[1]);
}
var inlineScripts = [];
var ire = /<script>([\s\S]*?)<\/script>/g;
var im;
while ((im = ire.exec(index)) !== null) inlineScripts.push(im[1]);
var wantHashes = inlineScripts.map(function (code) {
  return crypto.createHash('sha256').update(code.replace(/\r\n/g, '\n').replace(/\r/g, '\n'), 'utf8').digest('base64');
});
ok('CSP 内联脚本哈希与 index.html 一致', wantHashes.length > 0 &&
  wantHashes.every(function (h) { return hashes.indexOf(h) >= 0; }) &&
  hashes.length === wantHashes.length,
  'want=' + wantHashes.length + ' got=' + hashes.length);

/* csptest 探针脚本顺序与 index 一致 */
var cspTest = read('tools/csptest.js');
var probeBlock = (cspTest.match(/var PROBE = \[([\s\S]*?)\]\.join/) || [])[1] || '';
var probeScripts = [];
var pre = /<script src="([^"]+)"><\/script>/g;
var pm;
while ((pm = pre.exec(probeBlock)) !== null) probeScripts.push(pm[1]);
var probePos = probeScripts.map(function (s) { return indexScripts.indexOf(s); });
ok('csptest 探针脚本均存在于 index.html', probePos.every(function (p) { return p >= 0; }),
  probeScripts.filter(function (s, i) { return probePos[i] < 0; }).join(',') || 'all');
ok('csptest 探针脚本顺序与 index.html 一致', probePos.every(function (p, i) {
  return i === 0 || p > probePos[i - 1];
}), probePos.join(','));

/* build-standalone 使用 index 顺序内联；若产物存在，必需模块标记顺序一致 */
var bs = read('tools/build-standalone.js');
ok('build-standalone 从 index.html 内联并保持顺序', /INDEX\s*=\s*path\.join\(ROOT,\s*'index\.html'\)/.test(bs) &&
  /srcRe\.exec\(html\)/.test(bs));
var standalonePath = path.join(ROOT, 'astrum-standalone.html');
if (fs.existsSync(standalonePath)) {
  var standalone = fs.readFileSync(standalonePath, 'utf8');
  var sPos = required.map(function (x) {
    return standalone.indexOf('<!-- ' + x.script + ' -->');
  });
  ok('standalone 产物包含必需模块且顺序一致', sPos.every(function (p, i) {
    return p >= 0 && (i === 0 || p > sPos[i - 1]);
  }), sPos.join(','));
} else {
  ok('standalone 产物检查（未构建时跳过）', true, 'skipped: astrum-standalone.html 不存在');
}

/* build-pages 复制整个 core 目录且不复制 src/tools */
var bp = read('tools/build-pages.js');
ok('build-pages 以 core 目录为白名单来源', /RUNTIME_DIRS/.test(bp) && /'core'/.test(bp));
ok('类型/测试工具不进入 Pages 运行时目录', !fs.existsSync(path.join(ROOT, 'package.json')) &&
  !fs.existsSync(path.join(ROOT, 'tsconfig.json')));

console.log('\nRESULT ' + pass + '/' + (pass + fail));
process.exitCode = fail ? 1 : 0;
